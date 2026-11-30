import "dotenv/config";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import { generateContentWithRetry } from "./genaiRetry.js";
import {
  generateValidatedRecipe,
  InvalidGeneratedRecipeError,
} from "./recipeGeneration.js";
import {
  validateRecipeRequest,
} from "./recipeValidation.js";

// Tempo máximo para o Gemini responder (inclui as novas tentativas em genaiRetry.js).
const GENERATION_TIMEOUT_MS = Number(process.env.GENERATION_TIMEOUT_MS) || 30000;

class GenerationTimeoutError extends Error {}

const app = express();
const port = Number(process.env.PORT) || 3001;
app.use(express.json({ limit: "32kb" }));

app.post("/api/recipes/generate", async (req, res) => {
  let request;
  try {
    request = validateRecipeRequest(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    console.error("SmartPantry: GEMINI_API_KEY em falta no ficheiro .env");
    return res.status(503).json({
      code: "unavailable",
      error: "Configura GEMINI_API_KEY no ficheiro .env para ativar o Sous-Chef.",
    });
  }

  const { profile, selectedProducts, previousRecipes } = request;
  const prompt = [
    "És o Sous-Chef do SmartPantry. Cria uma receita segura, realista e em português europeu.",
    "Usa todos os ingredientes selecionados. Podes acrescentar outros ingredientes necessários; os que não estiverem na despensa serão assinalados como em falta.",
    "Respeita rigorosamente a dieta, alergias e ingredientes excluídos. Não incluas nem sugiras esses alimentos.",
    "As quantidades dos ingredientes enviados são limites máximos; não peças mais do que existe.",
    "Dá prioridade aos ingredientes marcados como priority=true, especialmente os que estão perto do fim da validade.",
    `Perfil ativo: ${JSON.stringify(profile)}.`,
    `Ingredientes selecionados e stock: ${JSON.stringify(selectedProducts)}.`,
    `Cada ingrediente selecionado tem de aparecer como item próprio no array "ingredients", com exatamente este nome: ${selectedProducts.map((product) => product.name).join(", ")}.`,
    `A receita tem de servir exatamente ${profile.servings} pessoas.`,
    ...(previousRecipes.length
      ? [
          `Já foram sugeridas estas receitas: ${JSON.stringify(previousRecipes)}. Cria uma receita diferente, com outro nome e outra preparação.`,
        ]
      : []),
    "Devolve apenas JSON com este formato: {\"name\":\"...\",\"preparationTime\":25,\"servings\":4,\"ingredients\":[{\"name\":\"Arroz\",\"quantity\":\"200\",\"unit\":\"g\"}],\"steps\":[\"...\" ]}.",
    "Cada ingrediente deve ter nome, quantidade e unidade. Os nomes dos ingredientes selecionados devem corresponder exatamente aos selecionados.",
    "Inclui pelo menos um passo de preparação numerável, sem numerar o texto do passo.",
  ].join("\n");

  const controller = new AbortController();
  let timer;
  let recipe;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const generation = generateValidatedRecipe(
      (contents) =>
        generateContentWithRetry(
          (request) => ai.models.generateContent(request),
          {
            model: "gemini-3.5-flash-lite",
            contents,
            config: {
              responseMimeType: "application/json",
              abortSignal: controller.signal,
            },
          },
        ),
      { prompt, request },
    );
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new GenerationTimeoutError("Gemini demorou demasiado a responder."));
      }, GENERATION_TIMEOUT_MS);
    });
    recipe = await Promise.race([generation, timeout]);
  } catch (error) {
    if (error instanceof GenerationTimeoutError) {
      console.error("SmartPantry: AI recipe generation failed", error.message);
      return res.status(504).json({ code: "timeout", error: error.message });
    }
    if (error instanceof InvalidGeneratedRecipeError) {
      console.error("SmartPantry: invalid AI recipe", error.message);
      return res.status(502).json({ code: "malformed", error: error.message });
    }
    console.error("SmartPantry: AI recipe generation failed", error.message);
    return res.status(503).json({
      code: "unavailable",
      error: "O Gemini está temporariamente indisponível.",
    });
  } finally {
    clearTimeout(timer);
  }

  return res.json({ recipe });
});

if (!process.env.VERCEL) {
  app.listen(port, "127.0.0.1", () => {
    console.log(`SmartPantry AI API listening on http://127.0.0.1:${port}`);
  });
}

export default app;
