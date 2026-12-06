import { STORAGE_KEY } from "./profileStorage.js";
import {
  PANTRY_INITIALIZED_KEY,
  PANTRY_STORAGE_KEY,
  STARTER_PANTRY_KEY,
} from "./pantryStorage.js";
import { RECIPE_BOOK_KEY } from "./recipeBookStorage.js";
import { SHOPPING_LIST_STORAGE_KEY } from "./shoppingListStorage.js";

export const DATA_EXPORT_VERSION = 1;
export const DATA_IMPORTED_EVENT = "smartpantry:data-imported";

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function assertRecords(items, label, validate) {
  if (!Array.isArray(items) || !items.every(validate)) {
    throw new Error(`O ficheiro contém dados inválidos em "${label}".`);
  }
}

function hasIdAndName(item) {
  return (
    isRecord(item) &&
    typeof item.id === "string" &&
    item.id.trim().length > 0 &&
    typeof item.name === "string" &&
    item.name.trim().length > 0
  );
}

export function createDataExport({ household, pantry, shoppingList, recipeBook }) {
  return {
    version: DATA_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    household: {
      profiles: household.profiles,
      activeProfileId: household.activeProfileId,
    },
    pantry: {
      products: pantry.products,
      categories: pantry.categories,
    },
    shoppingList: { items: shoppingList.items },
    recipeBook: {
      recipes: recipeBook.recipes,
      collections: recipeBook.collections,
      folders: recipeBook.folders,
    },
  };
}

export function parseDataImport(contents) {
  let data;
  try {
    data = JSON.parse(contents);
  } catch {
    throw new Error("O ficheiro não contém JSON válido.");
  }

  if (!isRecord(data) || data.version !== DATA_EXPORT_VERSION) {
    throw new Error("O formato do ficheiro não é suportado.");
  }

  const { household, pantry, shoppingList, recipeBook } = data;
  if (
    !isRecord(household) ||
    !isRecord(pantry) ||
    !isRecord(shoppingList) ||
    !isRecord(recipeBook)
  ) {
    throw new Error("O ficheiro não contém todas as secções necessárias.");
  }

  assertRecords(
    household.profiles,
    "perfis",
    (profile) =>
      hasIdAndName(profile) &&
      Number.isInteger(Number(profile.servings)) &&
      Number(profile.servings) >= 1 &&
      Number(profile.servings) <= 30 &&
      typeof profile.diet === "string" &&
      (profile.allergies === undefined ||
        (Array.isArray(profile.allergies) &&
          profile.allergies.every((item) => typeof item === "string"))) &&
      (profile.excluded === undefined ||
        (Array.isArray(profile.excluded) &&
          profile.excluded.every((item) => typeof item === "string"))),
  );
  assertRecords(
    pantry.products,
    "despensa",
    (product) =>
      hasIdAndName(product) &&
      Number.isFinite(Number(product.quantity)) &&
      Number(product.quantity) > 0 &&
      typeof product.unit === "string" &&
      typeof product.category === "string",
  );
  assertRecords(pantry.categories, "categorias", (category) => typeof category === "string");
  assertRecords(
    shoppingList.items,
    "lista de compras",
    (item) =>
      hasIdAndName(item) &&
      Number.isFinite(Number(item.quantity)) &&
      Number(item.quantity) > 0 &&
      typeof item.unit === "string",
  );
  assertRecords(recipeBook.recipes, "livro de receitas", hasIdAndName);
  assertRecords(
    recipeBook.collections,
    "coleções de receitas",
    (item) => hasIdAndName(item) && Array.isArray(item.recipeIds),
  );
  assertRecords(
    recipeBook.folders,
    "pastas de receitas",
    (item) => hasIdAndName(item) && Array.isArray(item.recipeIds),
  );
  if (
    household.activeProfileId !== null &&
    typeof household.activeProfileId !== "string"
  ) {
    throw new Error("O perfil ativo indicado no ficheiro é inválido.");
  }

  const profiles = household.profiles.map((profile) => ({
    ...profile,
    servings: Number(profile.servings),
    allergies: profile.allergies || [],
    excluded: profile.excluded || [],
  }));
  const activeProfileId = profiles.some(
    (profile) => profile.id === household.activeProfileId,
  )
    ? household.activeProfileId
    : (profiles[0]?.id ?? null);

  return {
    household: { profiles, activeProfileId },
    pantry: { products: pantry.products, categories: pantry.categories },
    shoppingList: { items: shoppingList.items },
    recipeBook: {
      recipes: recipeBook.recipes,
      collections: recipeBook.collections,
      folders: recipeBook.folders,
    },
  };
}

function mergeById(current, incoming) {
  const merged = [...current];
  const indexes = new Map(merged.map((item, index) => [item.id, index]));
  incoming.forEach((item) => {
    const index = indexes.get(item.id);
    if (index === undefined) {
      indexes.set(item.id, merged.length);
      merged.push(item);
    } else {
      merged[index] = item;
    }
  });
  return merged;
}

export function prepareImportedData(imported, current, mode) {
  if (mode === "overwrite") return imported;
  if (mode !== "merge") throw new Error("Escolhe como importar os dados.");

  const profiles = mergeById(current.household.profiles, imported.household.profiles);
  const currentActiveId = current.household.activeProfileId;
  const importedActiveId = imported.household.activeProfileId;
  const activeProfileId = profiles.some((profile) => profile.id === importedActiveId)
    ? importedActiveId
    : profiles.some((profile) => profile.id === currentActiveId)
      ? currentActiveId
      : (profiles[0]?.id ?? null);

  const categories = [...current.pantry.categories];
  const knownCategories = new Set(categories.map((category) => category.toLowerCase()));
  imported.pantry.categories.forEach((category) => {
    if (!knownCategories.has(category.toLowerCase())) {
      categories.push(category);
      knownCategories.add(category.toLowerCase());
    }
  });

  return {
    household: { profiles, activeProfileId },
    pantry: {
      products: mergeById(current.pantry.products, imported.pantry.products),
      categories,
    },
    shoppingList: {
      items: mergeById(current.shoppingList.items, imported.shoppingList.items),
    },
    recipeBook: {
      recipes: mergeById(current.recipeBook.recipes, imported.recipeBook.recipes),
      collections: mergeById(
        current.recipeBook.collections,
        imported.recipeBook.collections,
      ),
      folders: mergeById(current.recipeBook.folders, imported.recipeBook.folders),
    },
  };
}

export function saveImportedData(storage, data) {
  const entries = [
    [STORAGE_KEY, data.household],
    [PANTRY_STORAGE_KEY, data.pantry],
    [PANTRY_INITIALIZED_KEY, "true"],
    [STARTER_PANTRY_KEY, "true"],
    [SHOPPING_LIST_STORAGE_KEY, data.shoppingList],
    [RECIPE_BOOK_KEY, data.recipeBook],
  ];
  const previous = entries.map(([key]) => [key, storage.getItem(key)]);

  try {
    entries.forEach(([key, value]) => {
      storage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    });
  } catch (error) {
    previous.forEach(([key, value]) => {
      try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch (rollbackError) {
        console.error("SmartPantry: não foi possível reverter a importação", rollbackError);
      }
    });
    throw error;
  }
}
