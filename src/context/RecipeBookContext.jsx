import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  loadRecipeBook,
  saveRecipeBook,
  saveRecipeToBook,
  markRecipePrepared,
  removeRecipeFromBook,
  createRecipeCollection,
  addRecipeToCollection as addRecipeToCollectionState,
  removeRecipeFromCollection as removeRecipeFromCollectionState,
  deleteRecipeCollection,
  createRecipeFolder,
  addRecipeToFolder as addRecipeToFolderState,
  deleteRecipeFolder,
  saveRecipeToCollection,
  emptyRecipeBook,
} from "../services/recipeBookStorage";
import { DATA_IMPORTED_EVENT } from "../services/dataPortability";

const Context = createContext(null);

export function RecipeBookProvider({ children }) {
  const [state, setState] = useState(loadRecipeBook);
  useEffect(() => saveRecipeBook(state), [state]);
  useEffect(() => {
    const reload = () => setState(loadRecipeBook());
    window.addEventListener(DATA_IMPORTED_EVENT, reload);
    return () => window.removeEventListener(DATA_IMPORTED_EVENT, reload);
  }, []);

  function saveRecipe(recipe) {
    const result = saveRecipeToBook(state, recipe);
    if (!result.duplicate) setState(result.state);
    return { ok: true, ...result };
  }

  function removeRecipe(id) {
    setState((old) => removeRecipeFromBook(old, id));
  }

  function markPrepared(id) {
    setState((old) => markRecipePrepared(old, id));
  }

  function createCollection(name) {
    const result = createRecipeCollection(state, name);
    if (result.ok) setState(result.state);
    return result;
  }

  function deleteCollection(id) {
    setState((old) => deleteRecipeCollection(old, id));
  }

  function addRecipeToCollection(recipeId, collectionId) {
    setState((old) =>
      addRecipeToCollectionState(old, recipeId, collectionId),
    );
  }

  function saveRecipeInCollection(recipe, collectionId = null) {
    setState((old) => saveRecipeToCollection(old, recipe, collectionId));
  }

  function createCollectionWithRecipe(name, recipe) {
    setState((old) => {
      const saveResult = saveRecipeToBook(old, recipe);
      const collectionResult = createRecipeCollection(saveResult.state, name);
      if (!collectionResult.ok) return old;
      return addRecipeToCollectionState(
        collectionResult.state,
        saveResult.recipe.id,
        collectionResult.collection.id,
      );
    });
  }

  function removeRecipeFromCollection(recipeId, collectionId) {
    setState((old) =>
      removeRecipeFromCollectionState(old, recipeId, collectionId),
    );
  }

  function createFolder(name) {
    const result = createRecipeFolder(state, name);
    if (result.ok) setState(result.state);
    return result;
  }

  function addRecipeToFolder(recipeId, folderId) {
    setState((old) => addRecipeToFolderState(old, recipeId, folderId));
  }

  function deleteFolder(id) {
    setState((old) => deleteRecipeFolder(old, id));
  }

  const value = useMemo(
    () => ({
      recipes: state.recipes,
      collections: state.collections,
      folders: state.folders,
      saveRecipe,
      saveRecipeInCollection,
      createCollectionWithRecipe,
      removeRecipe,
      markPrepared,
      createCollection,
      deleteCollection,
      addRecipeToCollection,
      removeRecipeFromCollection,
      createFolder,
      addRecipeToFolder,
      deleteFolder,
      reset: () => setState(emptyRecipeBook()),
    }),
    [state],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useRecipeBook = () => useContext(Context);
