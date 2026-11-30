const KEY = "smartpantry:v1:shopping-list";

const empty = () => ({ items: [] });

export function loadShoppingList() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!parsed || !Array.isArray(parsed.items)) return empty();
    return {
      items: parsed.items.filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.quantity === "number",
      ),
    };
  } catch {
    return empty();
  }
}

export function saveShoppingList(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("SmartPantry: não foi possível guardar a lista de compras", error);
  }
}

export function validateShoppingItem(item) {
  const errors = {};
  if (!item.name?.trim()) errors.name = "O nome do produto é obrigatório.";
  if (item.quantity === "" || item.quantity === null || item.quantity === undefined) {
    errors.quantity = "A quantidade deve ser um número.";
  } else if (!Number.isFinite(Number(item.quantity))) {
    errors.quantity = "A quantidade deve ser um número.";
  } else if (Number(item.quantity) <= 0) {
    errors.quantity = "A quantidade deve ser superior a 0.";
  }
  return errors;
}

export function newShoppingItemId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `shopping-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const SHOPPING_LIST_STORAGE_KEY = KEY;
