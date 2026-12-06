// Ingredientes proibidos por estilo alimentar (nomes em PT e EN; são normalizados na comparação).
const MEAT = [
  "frango", "chicken", "carne", "vaca", "porco", "beef", "pork", "lamb",
  "bacon", "chorizo", "ham", "sausage", "turkey",
];
const FISH = ["peixe", "atum", "fish", "salmon", "cod", "prawns", "shrimp", "anchovy"];
const ANIMAL_PRODUCTS = [
  "leite", "ovos", "manteiga", "queijo", "butter", "cheese", "parmesan",
  "cheddar cheese", "cream", "double cream", "yogurt", "honey", "egg",
  "iogurte", "natas", "mel",
];

export const DIET_RESTRICTIONS = {
  vegetarian: [...MEAT, ...FISH],
  vegetariana: [...MEAT, ...FISH],
  vegan: [...MEAT, ...FISH, ...ANIMAL_PRODUCTS],
  vegana: [...MEAT, ...FISH, ...ANIMAL_PRODUCTS],
  pescetarian: MEAT,
  pescetariana: MEAT,
};

/** true se a receita não tiver nenhum ingrediente proibido pelo estilo alimentar. */
export function isCompatibleWithDiet(recipe, diet) {
  const forbidden = DIET_RESTRICTIONS[String(diet || "").trim().toLowerCase()] || [];
  return !recipe.ingredients.some((ingredient) =>
    forbidden.some((name) => ingredientMatches(ingredient, name)),
  );
}


const RECIPES = [
  {
    id: "pancakes",
    name: "Panquecas",
    ingredients: ["Farinha", "Leite", "Ovos", "Manteiga"],
    ingredientQuantities: {
      Farinha: "200 g",
      Leite: "250 ml",
      Ovos: "2",
      Manteiga: "30 g",
    },
    preparationTime: 20,
    servings: 4,
    steps: [
      "Mistura a farinha, o leite, os ovos e a manteiga derretida.",
      "Deixa a massa descansar durante 5 minutos.",
      "Cozinha pequenas porções numa frigideira untada.",
      "Serve com o acompanhamento preferido.",
    ],
    diet: "Vegetariana",
    tags: ["vegetariana"],
  },
  {
    id: "tomato-omelette",
    name: "Omelete com Tomate",
    ingredients: ["Ovos", "Tomate", "Leite"],
    ingredientQuantities: { Ovos: "3", Tomate: "1", Leite: "30 ml" },
    preparationTime: 15,
    servings: 2,
    steps: [
      "Corta o tomate em cubos pequenos.",
      "Bate os ovos com o leite e uma pitada de sal.",
      "Salteia o tomate numa frigideira durante 2 minutos.",
      "Junta os ovos batidos e cozinha em lume brando durante 4 minutos.",
      "Dobra a omelete ao meio e serve.",
    ],
    diet: "Vegetariana",
    tags: ["vegetariana"],
  },
  {
    id: "rice-pudding",
    name: "Arroz Doce",
    ingredients: ["Arroz", "Leite", "Açúcar"],
    ingredientQuantities: { Arroz: "150 g", Leite: "1 L", "Açúcar": "120 g" },
    preparationTime: 45,
    servings: 6,
    steps: [
      "Lava o arroz em água corrente.",
      "Coze o arroz no leite em lume brando durante 30 minutos, mexendo com frequência.",
      "Junta o açúcar e cozinha mais 5 minutos.",
      "Deixa arrefecer durante 10 minutos antes de servir.",
    ],
    diet: "Vegetariana",
    tags: ["vegetariana"],
  },
  {
    id: "chicken-rice",
    name: "Arroz de Frango",
    ingredients: ["Frango", "Arroz", "Cebola"],
    ingredientQuantities: { Frango: "500 g", Arroz: "300 g", Cebola: "1" },
    preparationTime: 40,
    servings: 4,
    steps: [
      "Pica a cebola e corta o frango em pedaços.",
      "Refoga a cebola num tacho durante 3 minutos.",
      "Junta o frango e cozinha durante 8 minutos.",
      "Adiciona o arroz e o dobro de água e coze durante 15 minutos.",
      "Retira do lume, tapa e deixa repousar 5 minutos antes de servir.",
    ],
    diet: "Omnívora",
    tags: [],
  },
  {
    id: "peanut-noodles",
    name: "Massa com Amendoim",
    ingredients: ["Massa", "Amendoins", "Molho de Soja"],
    ingredientQuantities: { Massa: "250 g", Amendoins: "60 g", "Molho de Soja": "3 colheres de sopa" },
    preparationTime: 20,
    servings: 2,
    steps: [
      "Coze a massa em água a ferver durante 10 minutos.",
      "Torra os amendoins numa frigideira durante 3 minutos.",
      "Escorre a massa e envolve-a no molho de soja.",
      "Serve com os amendoins por cima.",
    ],
    diet: "Vegana",
    tags: ["vegana"],
  },
];

const INGREDIENT_ALIASES = {
  eggs: "eggs",
  ovos: "eggs",
  tomato: "tomato",
  tomate: "tomato",
  milk: "milk",
  leite: "milk",
  rice: "rice",
  arroz: "rice",
  sugar: "sugar",
  açúcar: "sugar",
  acucar: "sugar",
  chicken: "chicken",
  frango: "chicken",
  onion: "onion",
  cebola: "onion",
  noodles: "noodles",
  massa: "noodles",
  peanuts: "peanuts",
  amendoins: "peanuts",
  "soy sauce": "soy sauce",
  "molho de soja": "soy sauce",
  flour: "flour",
  farinha: "flour",
  butter: "butter",
  manteiga: "butter",
  cheese: "cheese",
  queijo: "cheese",
  amendoim: "peanuts",
  peanut: "peanuts",
  cogumelo: "mushrooms",
  cogumelos: "mushrooms",
  mushroom: "mushrooms",
  mushrooms: "mushrooms",
};


// API pública de receitas em português: https://github.com/DenilsonRabelo/API-Receitas
//   GET /receitas/todas?page=<n>&limit=<máx. 100>          -> todas as receitas
//   GET /receitas/descricao?descricao=<texto>&page=1&limit=<n> -> pesquisa
// Sem chave e aceita pedidos do browser.
const RECIPES_API_BASE = "https://api-receitas-pi.vercel.app/receitas";
const RECIPES_API_LIMIT = 20;
const API_TIMEOUT_MS = 8000;
const ALL_RECIPES_CACHE_MS = 10 * 60 * 1000; // a lista completa muda pouco: pede-a no máx. a cada 10 min
const ALL_RECIPES_MAX_PAGES = 5;

export const AI_RECIPE = {
  id: "ai-leftover-rice-frittata",
  name: "Frittata de Arroz",
  ingredients: ["Arroz", "Ovos", "Leite", "Queijo"],
  ingredientQuantities: {
    Arroz: "2 chávenas",
    Ovos: "4",
    Leite: "100 ml",
    Queijo: "50 g",
  },
  preparationTime: 25,
  servings: 3,
  steps: [
    "Bate os ovos com o leite e o queijo.",
    "Mistura o arroz cozido.",
    "Cozinha em frigideira até dourar.",
    "Termina no forno ou com a frigideira tapada até ficar firme.",
  ],
  source: "AI",
  diet: "Vegetariana",
  tags: ["vegetariana"],
};

function singular(word) {
  if (word.endsWith("oes")) return word.slice(0, -2); // tomatoes -> tomato
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1); // eggs -> egg
  return word;
}

export function normalizeIngredientName(name) {
  const normalized = String(name || "").trim().toLowerCase();
  return singular(INGREDIENT_ALIASES[normalized] || normalized);
}

function isServiceUnavailable() {
  return (
    typeof window !== "undefined" &&
    (window.localStorage.getItem("smartpantry:v1:recipe-service") ===
      "unavailable" ||
      new URLSearchParams(window.location.search).get("recipeService") ===
        "unavailable")
  );
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** "1. Tempere o frango. 2. Aqueça o óleo." -> ["Tempere o frango.", "Aqueça o óleo."] */
export function splitSteps(text) {
  return String(text || "")
    .split(/(?:^|\s)\d+\.\s+/)
    .map((step) => step.trim())
    .filter(Boolean);
}

/** Converte uma receita da API-Receitas para o formato usado pela app. */
export function mapApiRecipe(item) {
  const lines = String(item.ingredientes || "")
    .split(/,\s*/)
    .map((line) => line.trim())
    .filter(Boolean);
  // Nomes base ("peito de frango", "cebola"…) servem para comparar com a despensa.
  const baseNames = item.IngredientesBase?.[0]?.nomesIngrediente;
  const ingredients = (Array.isArray(baseNames) && baseNames.length ? baseNames : lines).map(
    (name) => capitalize(String(name).trim()),
  );
  // Quantidade de cada ingrediente = a linha original que o menciona ("500g de peito de frango em cubos").
  const mentions = (line, name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // palavra inteira: "pimenta" não corresponde a "pimentão"
    return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "iu").test(line);
  };
  const ingredientQuantities = Object.fromEntries(
    ingredients.map((name) => [name, lines.find((line) => mentions(line, name)) || ""]),
  );
  return {
    id: `api-receitas-${item.id}`,
    name: String(item.receita || "").trim(),
    ingredients,
    ingredientQuantities,
    steps: splitSteps(item.modo_preparo),
    tags: item.tipo ? [item.tipo] : [],
    image: item.link_imagem || null,
    source: "api",
  };
}

async function fetchApiJson(path, params) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(`${RECIPES_API_BASE}${path}?${new URLSearchParams(params)}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Recipe API failed: HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const toRecipes = (data) =>
  (data.items || []).map(mapApiRecipe).filter((recipe) => recipe.name);

export async function searchPublicRecipes(query) {
  const data = await fetchApiJson("/descricao", {
    descricao: query,
    page: "1",
    limit: String(RECIPES_API_LIMIT),
  });
  return toRecipes(data);
}

let allRecipesCache = null; // { at, recipes }

/** Todas as receitas da API (com cache), para sugerir receitas a partir da despensa. */
export async function fetchAllPublicRecipes() {
  if (allRecipesCache && Date.now() - allRecipesCache.at < ALL_RECIPES_CACHE_MS) {
    return allRecipesCache.recipes;
  }
  const recipes = [];
  let page = 1;
  let totalPages = 1;
  do {
    const data = await fetchApiJson("/todas", { page: String(page), limit: "100" });
    recipes.push(...toRecipes(data));
    totalPages = Number(data.meta?.totalPages) || 1;
    page += 1;
  } while (page <= totalPages && page <= ALL_RECIPES_MAX_PAGES);
  allRecipesCache = { at: Date.now(), recipes };
  return recipes;
}

/** Só para testes. */
export function clearPublicRecipesCache() {
  allRecipesCache = null;
}

function localRecipes() {
  return RECIPES.map((recipe) => ({
    ...recipe,
    ingredients: [...recipe.ingredients],
    tags: [...recipe.tags],
    source: "local",
  }));
}

/**
 * Receitas locais + receitas da API pública.
 *  - com `query`: pesquisa na API;
 *  - com `{ all: true }`: todas as receitas da API (para filtrar por um produto da despensa);
 *  - sem nenhum dos dois: só as receitas locais.
 * Se a API falhar (sem rede, timeout), continua só com as receitas locais.
 */
export async function loadRecipes(query = "", { all = false } = {}) {
  if (isServiceUnavailable()) {
    throw new Error("Recipe service unavailable");
  }
  const local = localRecipes();
  const term = String(query).trim();

  let remote = [];
  try {
    if (term) remote = await searchPublicRecipes(term);
    else if (all) remote = await fetchAllPublicRecipes();
  } catch (error) {
    console.warn("SmartPantry: public recipe API unavailable", error);
  }
  const localNames = new Set(local.map((recipe) => recipe.name.toLowerCase()));
  return [
    ...local,
    ...remote.filter((recipe) => !localNames.has(recipe.name.toLowerCase())),
  ];
}

/**
 * Formas comparáveis de um nome: traduzida pelos aliases ("ovos" -> "egg"), original ("ovo")
 * e palavra a palavra ("óleo de amendoim" -> "óleo de peanut"), para apanhar formas derivadas.
 */
function nameKeys(name) {
  const lower = String(name || "").trim().toLowerCase();
  const raw = singular(lower);
  const byWord = lower
    .split(/\s+/)
    .map((word) => singular(INGREDIENT_ALIASES[word] || word))
    .join(" ");
  return [...new Set([normalizeIngredientName(name), raw, byWord])].filter(Boolean);
}

function containsWords(text, words) {
  if (text === words) return true;
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, "u").test(text);
}

/**
 * true se `name` (produto da despensa, alergia, alimento proibido…) corresponder ao ingrediente:
 * mesmo nome (PT/EN, singular/plural) ou nome contido no ingrediente como palavra inteira
 * ("Frango" -> "Peito de frango", mas "pimenta" não -> "pimentão").
 */
export function ingredientMatches(ingredient, name) {
  const ingredientKeys = nameKeys(ingredient);
  return nameKeys(name).some((key) =>
    ingredientKeys.some((ingredientKey) => containsWords(ingredientKey, key)),
  );
}

/** Produto da despensa que corresponde ao ingrediente, ou null. */
export function findPantryProduct(ingredient, products) {
  return products.find((product) => ingredientMatches(ingredient, product.name)) || null;
}

export function ingredientOverlap(recipe, products) {
  const inStock = recipe.ingredients.filter((ingredient) =>
    Boolean(findPantryProduct(ingredient, products)),
  );
  const missing = recipe.ingredients.filter(
    (ingredient) => !findPantryProduct(ingredient, products),
  );
  return {
    inStock,
    missing,
    percentage: Math.round((inStock.length / recipe.ingredients.length) * 100),
  };
}

/** true se a receita tiver algum dos ingredientes indicados (alergias ou alimentos excluídos). */
export function containsRestrictedIngredient(recipe, names = []) {
  return recipe.ingredients.some((ingredient) =>
    names.some((name) => ingredientMatches(ingredient, name)),
  );
}

/** Restrições do perfil, sem valores vazios nem "nenhuma"/"nenhum". */
export function profileRestrictions(profile) {
  const clean = (values) =>
    (Array.isArray(values) ? values : [])
      .map((value) => String(value).trim())
      .filter((value) => value && !/^(nenhum|nenhuma|none|-)$/i.test(value));
  return { allergies: clean(profile?.allergies), excluded: clean(profile?.excluded) };
}

/**
 * Ingredientes da receita que entram em conflito com o perfil:
 * alergias (incluindo formas derivadas, ex. "Óleo de amendoim" -> "Amendoins"),
 * ingredientes excluídos e dieta.
 */
export function findProfileConflicts(recipe, profile) {
  const { allergies, excluded } = profileRestrictions(profile);
  const conflicts = [];
  for (const ingredient of recipe?.ingredients ?? []) {
    const allergy = allergies.find((name) => ingredientMatches(ingredient, name));
    const excludedName = excluded.find((name) => ingredientMatches(ingredient, name));
    if (allergy) conflicts.push({ ingredient, type: "allergy", restriction: allergy });
    else if (excludedName) conflicts.push({ ingredient, type: "excluded", restriction: excludedName });
    else if (!isCompatibleWithDiet({ ingredients: [ingredient] }, profile?.diet)) {
      conflicts.push({ ingredient, type: "diet", restriction: profile.diet });
    }
  }
  return conflicts;
}
