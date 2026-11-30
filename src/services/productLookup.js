const PRODUCTS_BY_BARCODE = new Map([
  ["5601234567890", { name: "Leite", category: "Dairy", unit: "L" }],
  [
    "3017620422003",
    { name: "Nutella", category: "Other", quantity: 400, unit: "g" },
  ],
]);

const BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

function isLookupServiceUnavailable() {
  return (
    typeof window !== "undefined" &&
    (window.localStorage.getItem("smartpantry:v1:product-lookup-service") ===
      "unavailable" ||
      new URLSearchParams(window.location.search).get("productLookup") ===
        "unavailable")
  );
}

// Base de dados pública Open Food Facts (sem chave, aceita pedidos do browser).
const OFF_URL = "https://world.openfoodfacts.org/api/v2/product";
const OFF_FIELDS = [
  "product_name",
  "product_name_pt",
  "generic_name",
  "categories_tags",
  "product_quantity",
  "product_quantity_unit",
].join(",");
const LOOKUP_TIMEOUT_MS = 8000;

// categories_tags da Open Food Facts -> categorias da app (DEFAULT_CATEGORIES).
// A ordem importa: a primeira regra que corresponder ganha.
const CATEGORY_RULES = [
  [/beverage|drink|water|juice|soda/, "Beverages"],
  [/dair|milk|chees|yogurt|yoghurt|butter|cream/, "Dairy"],
  [/fish|seafood|tuna|salmon|cod|sardine/, "Fish"],
  [/meat|chicken|beef|pork|ham|sausage|poultr/, "Meat"],
  [/fruit/, "Fruit"],
  [/vegetable|legume/, "Vegetables"],
  [/cereal|grain|pasta|rice|bread|flour/, "Grains"],
];

export function mapCategory(tags = []) {
  const joined = tags.join(" ").toLowerCase();
  return CATEGORY_RULES.find(([re]) => re.test(joined))?.[1] ?? "Other";
}

/** Converte o tamanho standard da OFF (ex.: 1000 ml) para quantidade/unidade da app (1 L). */
export function mapSize(product) {
  let quantity = Number(product.product_quantity);
  let unit = String(product.product_quantity_unit || "").toLowerCase();
  if (!Number.isFinite(quantity) || quantity <= 0) return {};
  if (unit === "l") unit = "L";
  if (unit === "g" && quantity >= 1000) {
    quantity /= 1000;
    unit = "kg";
  } else if (unit === "ml" && quantity >= 1000) {
    quantity /= 1000;
    unit = "L";
  }
  return ["g", "kg", "ml", "L"].includes(unit) ? { quantity, unit } : {};
}

async function fetchOpenFoodFacts(code) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(`${OFF_URL}/${code}.json?fields=${OFF_FIELDS}`, {
      signal: controller.signal,
    });
    if (res.status === 404) return null; // código não listado
    if (!res.ok) throw new Error(`Product lookup failed: HTTP ${res.status}`);
    const data = await res.json();
    if (data.status !== 1 || !data.product) return null;

    const p = data.product;
    const name = (p.product_name_pt || p.product_name || p.generic_name || "").trim();
    if (!name) return null;
    return { name, category: mapCategory(p.categories_tags), ...mapSize(p) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Procura um produto pelo código de barras.
 * Devolve { name, category, quantity?, unit? }, ou null se o código não estiver listado.
 * Lança erro se o serviço estiver indisponível (sem rede, timeout, erro HTTP).
 */
export async function lookupProductByBarcode(barcode) {
  if (isLookupServiceUnavailable()) {
    throw new Error("Product lookup service unavailable");
  }
  const code = String(barcode ?? "").trim();
  if (!/^\d{8,14}$/.test(code)) return null;

  // Catálogo local primeiro: mantém os cenários de teste determinísticos e sem rede.
  const local = PRODUCTS_BY_BARCODE.get(code);
  if (local) return { ...local };

  return fetchOpenFoodFacts(code);
}

/** Leitor nativo do browser (Chrome/Android), ou null se não for suportado. */
export function createBarcodeDetector() {
  if (typeof window === "undefined" || !("BarcodeDetector" in window)) {
    return null;
  }
  try {
    return new window.BarcodeDetector({ formats: BARCODE_FORMATS });
  } catch {
    return null;
  }
}

/**
 * Lê o código de barras de uma imagem. Usa o BarcodeDetector quando existe;
 * caso contrário (ou se nada for detetado) recorre ao nome do ficheiro
 * (ex.: "barcode_3017620422003.png"). Devolve null se não houver código legível.
 */
export async function detectBarcodeFromImage(file) {
  const detector = createBarcodeDetector();
  if (detector && typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      const [result] = await detector.detect(bitmap);
      bitmap.close?.();
      if (result?.rawValue) return result.rawValue;
    } catch (error) {
      console.warn("SmartPantry: barcode detection failed", error);
    }
  }
  return file.name?.match(/barcode[_-](\d{8,14})/i)?.[1] ?? null;
}
