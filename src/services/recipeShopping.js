import { parseQuantity } from "./cookMode.js";

export function recipeShoppingQuantity(recipe, ingredient) {
  const raw = recipe.ingredientQuantities?.[ingredient] || "";
  const parsed = raw ? parseQuantity(raw) : null;
  if (!parsed) return { quantity: 1, unit: "un" };
  const unit = raw.match(/^\s*\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?\s*(.*?)\s*$/)?.[1];
  return { quantity: parsed.amount, unit: unit?.trim() || "un" };
}
