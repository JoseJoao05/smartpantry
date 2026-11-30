import {
  getMissingSelectedIngredients,
  validateGeneratedRecipe,
} from "./recipeValidation.js";

const MAX_RECIPE_ATTEMPTS = 2;

export class InvalidGeneratedRecipeError extends Error {}

export async function generateValidatedRecipe(generateContent, { prompt, request }) {
  let contents = prompt;

  for (let attempt = 1; attempt <= MAX_RECIPE_ATTEMPTS; attempt += 1) {
    const response = await generateContent(contents);

    try {
      const generated = JSON.parse(response.text);
      const missingIngredients = getMissingSelectedIngredients(
        generated,
        request.selectedProducts,
      );

      if (missingIngredients.length && attempt < MAX_RECIPE_ATTEMPTS) {
        contents = [
          prompt,
          `A resposta anterior omitiu ingredientes selecionados. Corrige a receita e inclui cada um destes ingredientes como um item próprio no array "ingredients", sem alterar os nomes: ${missingIngredients.join(", ")}.`,
          "Mantém as quantidades dentro do stock disponível e devolve apenas o JSON da receita.",
        ].join("\n");
        continue;
      }

      return validateGeneratedRecipe(generated, request);
    } catch (error) {
      throw new InvalidGeneratedRecipeError(error.message);
    }
  }

  throw new InvalidGeneratedRecipeError("A IA não devolveu uma receita válida.");
}
