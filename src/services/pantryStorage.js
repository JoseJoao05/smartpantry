const KEY = "smartpantry:v1:pantry";
export const PANTRY_INITIALIZED_KEY = "smartpantry:v1:pantry-initialized";
export const STARTER_PANTRY_KEY = "smartpantry:v1:starter-pantry-v1";
const INITIALIZED_KEY = PANTRY_INITIALIZED_KEY;

export const DEFAULT_CATEGORIES = [
  "Dairy",
  "Bakery",
  "Grains",
  "Vegetables",
  "Fruit",
  "Meat",
  "Fish",
  "Beverages",
  "Other",
];
// Nomes mostrados ao utilizador; o valor guardado continua a ser a chave (ex.: "Dairy").
export const CATEGORY_LABELS = {
  Dairy: "Laticínios",
  Bakery: "Padaria",
  Grains: "Cereais",
  Vegetables: "Legumes",
  Fruit: "Fruta",
  Meat: "Carne",
  Fish: "Peixe",
  Beverages: "Bebidas",
  Other: "Outro",
};
export const categoryLabel = (category) => CATEGORY_LABELS[category] || category;

export const UNITS = ["un", "g", "kg", "ml", "L"];

const empty = () => ({ products: [], categories: [] });

export function createStarterPantry() {
  const dateAt = (days) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + days);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  };

  return {
    products: [
      { id: "starter-tomato", name: "Tomate", category: "Vegetables", quantity: 6, unit: "un", expiresAt: dateAt(5) },
      { id: "starter-potatoes", name: "Batatas", category: "Vegetables", quantity: 2, unit: "kg", expiresAt: dateAt(14) },
      { id: "starter-rice", name: "Arroz", category: "Grains", quantity: 1, unit: "kg", expiresAt: dateAt(180) },
      { id: "starter-butter", name: "Manteiga", category: "Dairy", quantity: 250, unit: "g", expiresAt: dateAt(30) },
      { id: "starter-eggs", name: "Ovos", category: "Dairy", quantity: 12, unit: "un", expiresAt: dateAt(14) },
      { id: "starter-pasta", name: "Massa", category: "Grains", quantity: 500, unit: "g", expiresAt: dateAt(180) },
      { id: "starter-milk", name: "Leite", category: "Dairy", quantity: 1, unit: "L", expiresAt: dateAt(3) },
    ],
    categories: [],
  };
}

export function loadPantry() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) {
      if (
        localStorage.getItem(INITIALIZED_KEY) === "true" ||
        localStorage.getItem(STARTER_PANTRY_KEY) === "true"
      ) return empty();

      const starter = createStarterPantry();
      localStorage.setItem(KEY, JSON.stringify(starter));
      localStorage.setItem(INITIALIZED_KEY, "true");
      localStorage.setItem(STARTER_PANTRY_KEY, "true");
      return starter;
    }

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.products)) return empty();

    if (
      parsed.products.length === 0 &&
      localStorage.getItem(STARTER_PANTRY_KEY) !== "true"
    ) {
      const starter = createStarterPantry();
      localStorage.setItem(KEY, JSON.stringify(starter));
      localStorage.setItem(INITIALIZED_KEY, "true");
      localStorage.setItem(STARTER_PANTRY_KEY, "true");
      return starter;
    }

    return {
      products: parsed.products.filter(
        (p) => p && typeof p.id === "string" && typeof p.name === "string",
      ),
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    };
  } catch {
    return empty();
  }
}

export function savePantry(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    localStorage.setItem(INITIALIZED_KEY, "true");
  } catch (err) {
    // Quota cheia ou armazenamento bloqueado (ex.: modo privado): a app continua em memória.
    console.warn("SmartPantry: não foi possível guardar em localStorage", err);
  }
}

export function validateProduct(product) {
  const errors = {};
  if (!product.name?.trim()) errors.name = "O nome do produto é obrigatório.";
  const qty = Number(product.quantity);
  if (product.quantity === "" || !Number.isFinite(qty) || qty <= 0)
    errors.quantity = "A quantidade deve ser superior a 0.";
  return errors;
}

export function validateCategory(name, existing) {
  const v = name?.trim();
  if (!v) return "O nome da categoria é obrigatório.";
  if (existing.some((c) => c.toLowerCase() === v.toLowerCase()))
    return "Essa categoria já existe.";
  return null;
}

/** Dias inteiros entre hoje e a data de validade (YYYY-MM-DD). Negativo = expirado. */
export function daysUntil(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

/** A expirar nas próximas 48 horas (inclui produtos já expirados). */
export function isExpiringSoon(product) {
  const days = daysUntil(product.expiresAt);
  return days !== null && days <= 2;
}

export function newProductId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `product-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export const PANTRY_STORAGE_KEY = KEY;
