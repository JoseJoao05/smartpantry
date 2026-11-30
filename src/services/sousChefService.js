// Pedido de receitas ao GenAI Sous-Chef (servidor em server/index.js) e tratamento de falhas.

export const AI_ERROR_MESSAGES = {
  timeout: "O Sous-Chef demorou demasiado a responder. Tenta novamente.",
  offline: "Sem ligação à internet. Verifica a tua rede e tenta novamente.",
  unavailable: "O Sous-Chef está temporariamente indisponível. Tenta mais tarde.",
  malformed: "Não foi possível ler a receita gerada. Tenta gerar outra.",
};

// O servidor desiste ao fim de 30 s; o browser espera um pouco mais para receber essa resposta.
export const AI_REQUEST_TIMEOUT_MS = 35000;

export class SousChefError extends Error {
  constructor(type, message = AI_ERROR_MESSAGES[type]) {
    super(message);
    this.name = "SousChefError";
    this.type = type;
  }
}

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const isText = (value) => typeof value === "string" && value.trim() !== "";

/** Converte a receita devolvida pelo serviço para o formato da app; lança "malformed" se vier incompleta. */
export function parseAiRecipe(candidate) {
  const valid =
    candidate &&
    isText(candidate.name) &&
    Number(candidate.preparationTime) > 0 &&
    Number(candidate.servings) > 0 &&
    Array.isArray(candidate.ingredients) &&
    candidate.ingredients.length > 0 &&
    candidate.ingredients.every(
      (item) =>
        item &&
        isText(item.name) &&
        (isText(item.quantity) || typeof item.quantity === "number") &&
        isText(item.unit),
    ) &&
    Array.isArray(candidate.steps) &&
    candidate.steps.some(isText);
  if (!valid) throw new SousChefError("malformed");

  const ingredients = candidate.ingredients.map((item) => ({
    name: item.name.trim(),
    quantity: String(item.quantity).trim(),
    unit: item.unit.trim(),
  }));
  return {
    id: `ai-${Date.now()}`,
    name: candidate.name.trim(),
    preparationTime: Number(candidate.preparationTime),
    servings: Number(candidate.servings),
    ingredients: ingredients.map(({ name }) => name),
    ingredientQuantities: Object.fromEntries(
      ingredients.map(({ name, quantity, unit }) => [name, `${quantity} ${unit}`]),
    ),
    omittedSelectedIngredients: Array.isArray(candidate.omittedSelectedIngredients)
      ? candidate.omittedSelectedIngredients.filter(isText).map((name) => name.trim()).slice(0, 20)
      : [],
    steps: candidate.steps.filter(isText).map((step) => step.trim()),
    source: "AI",
  };
}

/**
 * Pede uma receita ao Sous-Chef. Em caso de falha lança SousChefError com `type`:
 * timeout, offline, unavailable, malformed (ou invalid, com a mensagem do servidor).
 */
export async function requestAiRecipe(
  body,
  { fetchImpl = (...args) => fetch(...args), timeoutMs = AI_REQUEST_TIMEOUT_MS } = {},
) {
  if (isOffline()) throw new SousChefError("offline");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let payload = null;
  try {
    try {
      response = await fetchImpl("/api/recipes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") {
        throw new SousChefError("timeout");
      }
      // fetch só falha sem resposta quando não há rede.
      throw new SousChefError("offline");
    }
    try {
      payload = await response.json();
    } catch (error) {
      if (controller.signal.aborted) throw new SousChefError("timeout");
      payload = null;
    }
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (payload?.code && AI_ERROR_MESSAGES[payload.code]) {
      throw new SousChefError(payload.code);
    }
    if (response.status === 408 || response.status === 504) throw new SousChefError("timeout");
    if (response.status === 400 && isText(payload?.error)) {
      throw new SousChefError("invalid", payload.error);
    }
    throw new SousChefError("unavailable");
  }
  if (!payload) throw new SousChefError("malformed");
  return parseAiRecipe(payload.recipe);
}
