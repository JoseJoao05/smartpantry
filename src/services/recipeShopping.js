import { convertQuantity, parseQuantity } from "./cookMode.js";
import { normalizeIngredientName } from "./recipeService.js";

export function recipeShoppingQuantity(recipe, ingredient) {
  const raw = recipe.ingredientQuantities?.[ingredient] || "";
  const parsed = raw ? parseQuantity(raw) : null;
  if (!parsed) return { quantity: 1, unit: "un" };
  const unit = raw.match(/^\s*\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?\s*(.*?)\s*$/)?.[1];
  return { quantity: parsed.amount, unit: unit?.trim() || "un" };
}

/**
 * Se o ingrediente já estiver na lista noutra unidade compatível (ex.: 120 g e "Açúcar 1 kg"),
 * converte-o para a unidade da lista, para somar ao item existente em vez de criar outra linha.
 */
export function matchListedUnit(entry, items) {
  const listed = items.filter(
    (item) => normalizeIngredientName(item.name) === normalizeIngredientName(entry.name),
  );
  if (!listed.length || listed.some((item) => item.unit === entry.unit)) return entry;
  const parsed = parseQuantity(`${entry.quantity} ${entry.unit}`);
  for (const item of listed) {
    const quantity = convertQuantity(parsed, item.unit);
    if (quantity > 0) return { ...entry, quantity, unit: item.unit };
  }
  return entry;
}
