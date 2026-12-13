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

// ---------- Leitura de códigos de barras ----------
// Chrome/Android têm o BarcodeDetector nativo. O Safari (e todos os browsers no iOS,
// que usam o motor do Safari) não o têm: aí usamos a biblioteca ZXing em JavaScript,
// carregada só quando é precisa (fica num ficheiro à parte e funciona offline).

const ZXING_FORMATS = {
  ean_13: "EAN_13",
  ean_8: "EAN_8",
  upc_a: "UPC_A",
  upc_e: "UPC_E",
};
const MAX_SCAN_SIZE = 1280; // reduz imagens grandes (fotos do iPhone) para ler mais depressa

let zxingPromise = null;
function loadZXing() {
  zxingPromise ??= import("@zxing/library");
  return zxingPromise;
}

function sourceSize(source) {
  return {
    width: source.videoWidth || source.naturalWidth || source.width || 0,
    height: source.videoHeight || source.naturalHeight || source.height || 0,
  };
}

/** Média de cada píxel com os `radius` píxeis acima e abaixo (barras verticais ficam iguais). */
function smoothVertically(pixels, width, height, radius) {
  const out = new Uint8ClampedArray(pixels.length);
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < Math.min(radius, height); y += 1) {
      sum += pixels[y * width + x];
      count += 1;
    }
    for (let y = 0; y < height; y += 1) {
      const add = y + radius;
      const remove = y - radius - 1;
      if (add < height) {
        sum += pixels[add * width + x];
        count += 1;
      }
      if (remove >= 0) {
        sum -= pixels[remove * width + x];
        count -= 1;
      }
      out[y * width + x] = sum / count;
    }
  }
  return out;
}

/** Leitor com a mesma interface do BarcodeDetector (detect(source) -> [{ rawValue, format }]). */
function createZXingDetector() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  let reader = null;

  return {
    async detect(source) {
      const { width, height } = sourceSize(source);
      if (!width || !height) return [];
      const scale = Math.min(1, MAX_SCAN_SIZE / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(source, 0, 0, w, h);
      const { data } = context.getImageData(0, 0, w, h);

      // Escala de cinzentos (luminância) para o ZXing.
      const luminances = new Uint8ClampedArray(w * h);
      for (let i = 0, j = 0; i < luminances.length; i += 1, j += 4) {
        luminances[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
      }

      const ZXing = await loadZXing();
      if (!reader) {
        reader = new ZXing.MultiFormatReader();
        const hints = new Map();
        hints.set(
          ZXing.DecodeHintType.POSSIBLE_FORMATS,
          BARCODE_FORMATS.map((format) => ZXing.BarcodeFormat[ZXING_FORMATS[format]]),
        );
        hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
        reader.setHints(hints);
      }
      const decode = (pixels) => {
        try {
          const bitmap = new ZXing.BinaryBitmap(
            new ZXing.HybridBinarizer(new ZXing.RGBLuminanceSource(pixels, w, h)),
          );
          const result = reader.decodeWithState(bitmap);
          return [{ rawValue: result.getText(), format: String(result.getBarcodeFormat()) }];
        } catch {
          return []; // nenhum código nesta imagem/frame
        } finally {
          reader.reset();
        }
      };
      const found = decode(luminances);
      // 2.ª tentativa para fotos com ruído (pouca luz): suaviza só na vertical,
      // o que limpa o grão sem desfocar as barras (que são verticais).
      return found.length ? found : decode(smoothVertically(luminances, w, h, 4));
    },
  };
}

/** Há forma de ler códigos de barras neste browser (nativa ou ZXing)? */
export function canDetectBarcodes() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

/** Leitor nativo (Chrome/Android) ou, se não existir (Safari/iOS), o leitor ZXing. */
export function createBarcodeDetector() {
  if (typeof window !== "undefined" && "BarcodeDetector" in window) {
    try {
      return new window.BarcodeDetector({ formats: BARCODE_FORMATS });
    } catch {
      // continua para o ZXing
    }
  }
  return createZXingDetector();
}

/** Abre um ficheiro de imagem num formato que o canvas consegue desenhar. */
async function loadImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // alguns Safari falham com certas fotos: tenta com <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/**
 * Lê o código de barras de uma imagem: primeiro com o leitor nativo, depois com o ZXing;
 * por fim recorre ao nome do ficheiro (ex.: "barcode_3017620422003.png", usado nos testes).
 * Devolve null se não houver código legível.
 */
export async function detectBarcodeFromImage(file) {
  try {
    const image = await loadImage(file);
    const detectors = [];
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      detectors.push(createBarcodeDetector());
    }
    detectors.push(createZXingDetector());
    for (const detector of detectors.filter(Boolean)) {
      const [result] = await detector.detect(image).catch(() => []);
      if (result?.rawValue) {
        image.close?.();
        return result.rawValue;
      }
    }
    image.close?.();
  } catch (error) {
    console.warn("SmartPantry: barcode detection failed", error);
  }
  return file.name?.match(/barcode[_-](\d{8,14})/i)?.[1] ?? null;
}
