// Lógica do Cook Mode: tempos nos passos, ingredientes de cada passo, temporizadores
// e o desconto na despensa no fim da receita.
// Sem React, para poder ser testada com `node --test`.
import { ingredientMatches } from "./recipeService.js";

const STOPWORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "em", "no", "na", "nos", "nas",
  "com", "sem", "para", "por", "ao", "aos", "um", "uma", "q", "b", "qb", "gosto", "the", "of", "and",
]);

/** minúsculas e sem acentos: "Água" -> "agua" */
export function plainText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Forma comum de uma palavra (singular aproximado), aplicada aos dois lados da comparação. */
function stem(word) {
  if (word.length > 4 && word.endsWith("oes")) return `${word.slice(0, -3)}ao`; // limoes -> limao
  if (word.length > 4 && word.endsWith("aes")) return `${word.slice(0, -3)}ao`; // paes -> pao
  if (word.length > 3 && word.endsWith("ns")) return `${word.slice(0, -2)}m`; // amendoins -> amendoim
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function words(text) {
  return plainText(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stem);
}

/** Palavras que identificam um ingrediente: "Peito de frango" -> ["peito", "frango"] */
function keyWords(ingredient) {
  return words(ingredient).filter((word) => word.length >= 3 && !STOPWORDS.has(word) && !/^\d/.test(word));
}

/**
 * Ingredientes (com a quantidade) usados num passo: os que o texto do passo menciona.
 * "Cozinhar a massa em água" -> [{ name: "Massa", quantity: "400 g" }, { name: "Água", quantity: "1 L" }]
 */
export function stepIngredients(recipe, stepText) {
  const stepWords = new Set(words(stepText));
  return (recipe?.ingredients ?? [])
    .filter((ingredient) => keyWords(ingredient).some((word) => stepWords.has(word)))
    .map((name) => ({ name, quantity: recipe.ingredientQuantities?.[name] || "" }));
}

const UNIT_SECONDS = [
  [/^(h|hr|hrs|hora|horas)$/, 3600],
  [/^(min|mins|minuto|minutos)$/, 60],
  [/^(seg|segs|segundo|segundos)$/, 1],
];

function unitSeconds(unit) {
  return UNIT_SECONDS.find(([pattern]) => pattern.test(unit))?.[1] ?? null;
}

/**
 * Duração (em segundos) indicada num passo, ou null se não tiver tempo.
 * "Cozinhar durante 10 minutos" -> 600 · "5 a 10 min" -> 600 · "1 hora e 30 minutos" -> 5400
 */
export function parseStepDuration(stepText) {
  const text = plainText(stepText);
  const pattern =
    /(\d+(?:[.,]\d+)?)(?:\s*(?:a|-|ou|\/)\s*(\d+(?:[.,]\d+)?))?\s*(horas?|hrs?|h|minutos?|mins?|segundos?|segs?)(?![a-z])/g;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return null;

  const toSeconds = (match) => {
    const value = Number((match[2] ?? match[1]).replace(",", ".")); // intervalo: usa o maior valor
    return Math.round(value * unitSeconds(match[3]));
  };
  let total = toSeconds(matches[0]);
  // "1 hora e 30 minutos": soma a parte seguinte quando vem logo a seguir com "e".
  const next = matches[1];
  if (next) {
    const between = text.slice(matches[0].index + matches[0][0].length, next.index);
    if (/^\s*e\s*$/.test(between) && unitSeconds(next[3]) < unitSeconds(matches[0][3])) {
      total += toSeconds(next);
    }
  }
  return total > 0 ? total : null;
}

/** 600 -> "10:00" · 3725 -> "1:02:05" */
export function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// ---------- Temporizador (estado imutável; `now` em ms, ex. Date.now()) ----------
// status: "idle" (por iniciar) · "running" · "paused" · "finished"

export function createTimer(durationSeconds) {
  return { duration: durationSeconds, remainingMs: durationSeconds * 1000, endsAt: null, status: "idle" };
}

export function startTimer(timer, now) {
  if (timer.status === "running" || timer.status === "finished") return timer;
  return { ...timer, status: "running", endsAt: now + timer.remainingMs };
}

export function pauseTimer(timer, now) {
  if (timer.status !== "running") return timer;
  return { ...timer, status: "paused", remainingMs: Math.max(0, timer.endsAt - now), endsAt: null };
}

export function resetTimer(timer) {
  return createTimer(timer.duration);
}

/** Marca como terminado quando o tempo acabou. */
export function tickTimer(timer, now) {
  if (timer.status !== "running" || now < timer.endsAt) return timer;
  return { ...timer, status: "finished", remainingMs: 0, endsAt: null };
}

export function remainingSeconds(timer, now) {
  const ms = timer.status === "running" ? timer.endsAt - now : timer.remainingMs;
  return Math.max(0, Math.ceil(ms / 1000));
}

/**
 * Motivo para não deixar iniciar o Cook Mode, ou null se puder começar.
 * Só se cozinha com passos de preparação e com todos os ingredientes na despensa.
 * `overlap` vem de ingredientOverlap(recipe, products).
 */
export function cookModeBlocker(recipe, overlap) {
  if (!recipe?.steps?.length) return "Esta receita não tem passos de preparação.";
  if (!overlap || overlap.missing?.length) {
    const missing = overlap?.missing ?? recipe.ingredients ?? [];
    return `Para cozinhar precisas de todos os ingredientes. Falta: ${missing.join(", ")}.`;
  }
  return null;
}

// ---------- Fim da receita: quantidades consumidas e desconto na despensa ----------

// Unidades conhecidas: tipo (massa, volume, contagem) e fator para a unidade base (g, ml, un).
const UNITS = [
  [/^(kg|kgs|quilos?|quilogramas?)$/, "mass", 1000],
  [/^(g|gr|grs|gramas?)$/, "mass", 1],
  [/^(l|lt|lts|litros?)$/, "volume", 1000],
  [/^(ml|mls|mililitros?)$/, "volume", 1],
  [/^cl$/, "volume", 10],
  [/^dl$/, "volume", 100],
  [/^(chavenas?|xicaras?|copos?)$/, "volume", 240],
  [/^colher(es)? de sopa$/, "volume", 15],
  [/^colher(es)? de cha$/, "volume", 5],
  [/^(un|uns|unidades?|dentes?|fatias?|latas?|pacotes?|ovos?)$/, "count", 1],
];
const UNIT_PATTERN =
  "colher(?:es)? de sopa|colher(?:es)? de cha|chavenas?|xicaras?|copos?|quilogramas?|quilos?|kgs?|gramas?|grs?|g|mililitros?|mls?|litros?|lts?|l|cl|dl|unidades?|uns?|dentes?|fatias?|latas?|pacotes?";

function unitInfo(unit) {
  const value = plainText(unit).trim();
  if (!value) return { kind: "count", factor: 1 };
  const found = UNITS.find(([pattern]) => pattern.test(value));
  return found ? { kind: found[1], factor: found[2] } : null;
}

const round = (value) => Math.round(value * 1000) / 1000;

/** "200 g" -> { amount: 200, kind: "mass", factor: 1 } · "2" -> 2 un · "q.b." -> null */
export function parseQuantity(text) {
  const value = plainText(text);
  const match = value.match(
    new RegExp(`(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?)\\s*(${UNIT_PATTERN})?(?![a-z])`),
  );
  if (!match) return null;
  const raw = match[1].trim();
  let amount;
  if (raw.includes("/")) {
    const [whole, fraction] = raw.includes(" ") ? raw.split(/\s+/) : ["0", raw];
    const [n, d] = fraction.split("/").map(Number);
    amount = Number(whole) + n / d;
  } else {
    amount = Number(raw.replace(",", "."));
  }
  const unit = unitInfo(match[2] || "");
  if (!unit || !Number.isFinite(amount)) return null;
  return { amount, ...unit };
}

/** Converte uma quantidade para a unidade de um produto da despensa (null se não forem compatíveis). */
export function convertQuantity(parsed, toUnit) {
  const target = unitInfo(toUnit);
  if (!parsed || !target || parsed.kind !== target.kind) return null;
  return round((parsed.amount * parsed.factor) / target.factor);
}

const byExpiry = (a, b) => (a.expiresAt || "9999-12-31").localeCompare(b.expiresAt || "9999-12-31");

/**
 * Proposta do que a receita consome da despensa, um item por ingrediente:
 * { ingredient, productName, productIds, unit, available, amount, recipeQuantity }
 * `amount` vem na unidade do produto (null quando não dá para converter: o utilizador indica-a).
 */
export function planConsumption(recipe, products) {
  return (recipe?.ingredients ?? []).map((ingredient) => {
    const recipeQuantity = recipe.ingredientQuantities?.[ingredient] || "";
    const matches = products
      .filter((product) => ingredientMatches(ingredient, product.name))
      .sort(byExpiry);
    if (!matches.length) {
      return { ingredient, productName: null, productIds: [], unit: "", available: 0, amount: 0, recipeQuantity };
    }
    const unit = matches[0].unit;
    // Vários registos do mesmo produto (ex.: dois pacotes de arroz): usa primeiro o que expira antes.
    const usable = matches.filter((product) => unitInfo(product.unit)?.kind === unitInfo(unit)?.kind);
    const available = round(
      usable.reduce(
        (sum, product) =>
          sum + (convertQuantity({ amount: Number(product.quantity), ...unitInfo(product.unit) }, unit) ?? 0),
        0,
      ),
    );
    return {
      ingredient,
      productName: matches[0].name,
      productIds: usable.map((product) => product.id),
      unit,
      available,
      amount: convertQuantity(parseQuantity(recipeQuantity), unit),
      recipeQuantity,
    };
  });
}

/**
 * Aplica o consumo: devolve as quantidades novas e os produtos que ficam a zero (para remover).
 * `rows` = planConsumption(...) com `amount` confirmado pelo utilizador (na unidade de cada linha).
 */
export function applyConsumption(products, rows) {
  const stock = new Map(products.map((product) => [product.id, Number(product.quantity)]));
  const byId = new Map(products.map((product) => [product.id, product]));
  for (const row of rows) {
    let remaining = Number(row.amount) || 0;
    for (const id of row.productIds) {
      if (remaining <= 0) break;
      const product = byId.get(id);
      const current = stock.get(id);
      if (!product || current <= 0) continue;
      // quantidade do produto na unidade da linha
      const inRowUnit = convertQuantity({ amount: current, ...unitInfo(product.unit) }, row.unit);
      const take = Math.min(inRowUnit, remaining);
      remaining = round(remaining - take);
      const left = convertQuantity({ amount: inRowUnit - take, ...unitInfo(row.unit) }, product.unit);
      stock.set(id, round(left));
    }
  }
  const updates = [];
  const removals = [];
  for (const product of products) {
    const next = stock.get(product.id);
    if (next === Number(product.quantity)) continue;
    if (next <= 0.0005) removals.push(product.id);
    else updates.push({ id: product.id, quantity: next });
  }
  return { updates, removals };
}
