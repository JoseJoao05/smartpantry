// Origem da receita mostrada ao utilizador; o valor guardado mantém-se ("Catalog" / "AI").
export const sourceLabel = (source) => (source === "AI" ? "IA" : "Catálogo");

export const RECIPE_BOOK_KEY = "smartpantry:v1:recipe-book";

export const emptyRecipeBook = () => ({
  recipes: [],
  collections: [],
  folders: [],
});

export function loadRecipeBook() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECIPE_BOOK_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return emptyRecipeBook();
    return {
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
      collections: Array.isArray(parsed.collections) ? parsed.collections : [],
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
    };
  } catch {
    return emptyRecipeBook();
  }
}

export function saveRecipeBook(state) {
  try {
    localStorage.setItem(RECIPE_BOOK_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn("SmartPantry: não foi possível guardar o Recipe Book", error);
  }
}

export function saveRecipeToBook(state, recipe) {
  const normalizedName = String(recipe.name).trim().toLowerCase();
  const existing = state.recipes.find(
    (item) =>
      item.id === recipe.id ||
      String(item.name).trim().toLowerCase() === normalizedName,
  );
  if (existing) {
    return { state, recipe: existing, duplicate: true };
  }
  const savedRecipe = {
    ...recipe,
    preparationCount: Number(recipe.preparationCount) || 0,
    collectionIds: Array.isArray(recipe.collectionIds) ? recipe.collectionIds : [],
    folderIds: Array.isArray(recipe.folderIds) ? recipe.folderIds : [],
  };
  return {
    state: { ...state, recipes: [...state.recipes, savedRecipe] },
    recipe: savedRecipe,
    duplicate: false,
  };
}

export function markRecipePrepared(state, recipeId) {
  return {
    ...state,
    recipes: state.recipes.map((recipe) =>
      recipe.id === recipeId
        ? {
            ...recipe,
            preparationCount: (Number(recipe.preparationCount) || 0) + 1,
          }
        : recipe,
    ),
  };
}

export function removeRecipeFromBook(state, recipeId) {
  return {
    ...state,
    recipes: (state.recipes || []).filter((recipe) => recipe.id !== recipeId),
    collections: (state.collections || []).map((collection) => ({
      ...collection,
      recipeIds: (collection.recipeIds || []).filter((id) => id !== recipeId),
    })),
    folders: (state.folders || []).map((folder) => ({
      ...folder,
      recipeIds: (folder.recipeIds || []).filter((id) => id !== recipeId),
    })),
  };
}

export function createRecipeCollection(state, name) {
  const value = String(name || "").trim();
  if (!value) {
    return { ok: false, error: "O nome da coleção é obrigatório." };
  }

  const duplicate = (state.collections || []).some(
    (collection) =>
      String(collection.name).trim().toLowerCase() === value.toLowerCase(),
  );
  if (duplicate) {
    return { ok: false, error: "Já existe uma coleção com esse nome." };
  }

  const collection = {
    id: `collection-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: value,
    recipeIds: [],
  };
  return {
    ok: true,
    collection,
    state: {
      ...state,
      collections: [...(state.collections || []), collection],
    },
  };
}

export function addRecipeToCollection(state, recipeId, collectionId) {
  const collections = (state.collections || []).map((collection) =>
    collection.id === collectionId
      ? {
          ...collection,
          recipeIds: (collection.recipeIds || []).includes(recipeId)
            ? collection.recipeIds
            : [...(collection.recipeIds || []), recipeId],
        }
      : collection,
  );
  const recipes = (state.recipes || []).map((recipe) =>
    recipe.id === recipeId
      ? {
          ...recipe,
          collectionIds: (recipe.collectionIds || []).includes(collectionId)
            ? recipe.collectionIds
            : [...(recipe.collectionIds || []), collectionId],
        }
      : recipe,
  );
  return { ...state, collections, recipes };
}

export function saveRecipeToCollection(state, recipe, collectionId = null) {
  const result = saveRecipeToBook(state, recipe);
  if (!collectionId) return result.state;
  return addRecipeToCollection(result.state, result.recipe.id, collectionId);
}

/** Retira a receita da coleção. A receita continua no livro e nas outras coleções/pastas. */
export function removeRecipeFromCollection(state, recipeId, collectionId) {
  return {
    ...state,
    collections: (state.collections || []).map((collection) =>
      collection.id === collectionId
        ? {
            ...collection,
            recipeIds: (collection.recipeIds || []).filter((id) => id !== recipeId),
          }
        : collection,
    ),
    recipes: (state.recipes || []).map((recipe) =>
      recipe.id === recipeId
        ? {
            ...recipe,
            collectionIds: (recipe.collectionIds || []).filter(
              (id) => id !== collectionId,
            ),
          }
        : recipe,
    ),
  };
}

/** Elimina a coleção sem eliminar as receitas; limpa as referências à coleção nas receitas. */
export function deleteRecipeCollection(state, collectionId) {
  return {
    ...state,
    collections: (state.collections || []).filter(
      (collection) => collection.id !== collectionId,
    ),
    recipes: (state.recipes || []).map((recipe) => ({
      ...recipe,
      collectionIds: (recipe.collectionIds || []).filter((id) => id !== collectionId),
    })),
  };
}

export function createRecipeFolder(state, name) {
  const value = String(name || "").trim();
  if (!value) {
    return { ok: false, error: "O nome da pasta é obrigatório." };
  }

  const duplicate = (state.folders || []).some(
    (folder) =>
      String(folder.name).trim().toLowerCase() === value.toLowerCase(),
  );
  if (duplicate) {
    return { ok: false, error: "Já existe uma pasta com esse nome." };
  }

  const folder = {
    id: `folder-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: value,
    recipeIds: [],
  };
  return {
    ok: true,
    folder,
    state: {
      ...state,
      folders: [...(state.folders || []), folder],
    },
  };
}

export function addRecipeToFolder(state, recipeId, folderId) {
  const folders = (state.folders || []).map((folder) =>
    folder.id === folderId
      ? {
          ...folder,
          recipeIds: (folder.recipeIds || []).includes(recipeId)
            ? folder.recipeIds
            : [...(folder.recipeIds || []), recipeId],
        }
      : folder,
  );
  const recipes = (state.recipes || []).map((recipe) =>
    recipe.id === recipeId
      ? {
          ...recipe,
          folderIds: (recipe.folderIds || []).includes(folderId)
            ? recipe.folderIds
            : [...(recipe.folderIds || []), folderId],
        }
      : recipe,
  );
  return { ...state, folders, recipes };
}

/** Elimina a pasta sem eliminar as receitas; limpa as referências à pasta nas receitas. */
export function deleteRecipeFolder(state, folderId) {
  return {
    ...state,
    folders: (state.folders || []).filter((folder) => folder.id !== folderId),
    recipes: (state.recipes || []).map((recipe) => ({
      ...recipe,
      folderIds: (recipe.folderIds || []).filter((id) => id !== folderId),
    })),
  };
}

