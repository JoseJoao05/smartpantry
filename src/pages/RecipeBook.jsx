import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, Search, FolderPlus, Trash2, Play, ShoppingCart, CheckCircle2 } from "lucide-react";
import { BottomNav } from "../components/UI";
import { useRecipeBook } from "../context/RecipeBookContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { sourceLabel } from "../services/recipeBookStorage";
import { RecipeImage } from "../components/RecipeImage";
import { CookMode } from "../components/CookMode";
import { cookModeBlocker } from "../services/cookMode";
import { ingredientMatches, ingredientOverlap } from "../services/recipeService";
import { matchListedUnit, recipeShoppingQuantity } from "../services/recipeShopping";
import { usePantry } from "../context/PantryContext";

function RecipeRemovalDialog({ recipe, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!recipe) return undefined;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    cancelRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [Boolean(recipe), onCancel]);

  if (!recipe) return null;

  return (
    <div
      className="recipe-removal-backdrop"
      data-testid="recipe-removal-confirmation"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className="recipe-removal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-removal-title"
        aria-describedby="recipe-removal-description"
        ref={dialogRef}
      >
        <h2 id="recipe-removal-title">Remover receita?</h2>
        <p id="recipe-removal-description">
          Queres remover “{recipe.name}” do Livro de Receitas? Esta ação não pode ser anulada.
        </p>
        <div className="recipe-removal-actions">
          <button
            type="button"
            className="outline"
            data-testid="recipe-removal-cancel"
            onClick={onCancel}
            ref={cancelRef}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="recipe-removal-confirm"
            data-testid="recipe-removal-confirm"
            onClick={onConfirm}
          >
            Remover receita
          </button>
        </div>
      </section>
    </div>
  );
}

export function RecipeBook({ go }) {
  const {
    recipes,
    collections,
    folders,
    removeRecipe,
    markPrepared,
    createCollection,
    deleteCollection,
    addRecipeToCollection,
    removeRecipeFromCollection,
    createFolder,
    addRecipeToFolder,
    deleteFolder,
  } = useRecipeBook();
  const { products } = usePantry();
  const { items: shoppingItems, syncRecipeItems } = useShoppingList();
  const [selectedRecipeId, setSelectedRecipeId] = useState(null);
  const [recipeToRemove, setRecipeToRemove] = useState(null);
  const [cookingRecipe, setCookingRecipe] = useState(null); // receita aberta no Cook Mode
  const [selectedCollectionId, setSelectedCollectionId] = useState(null);
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [collectionName, setCollectionName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [folderError, setFolderError] = useState("");
  const [shoppingNotice, setShoppingNotice] = useState(null);

  useEffect(() => {
    if (!shoppingNotice) return undefined;
    const timer = setTimeout(() => setShoppingNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [shoppingNotice]);

  const selectedRecipe = recipes.find((recipe) => recipe.id === selectedRecipeId);
  const selectedCollection = collections.find(
    (collection) => collection.id === selectedCollectionId,
  );
  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId);

  const navigate = (key) =>
    go(
      key === "home"
        ? "dashboard"
        : key === "pantry"
          ? "pantry"
          : key === "recipes"
            ? "recipes"
            : key === "book"
              ? "recipe-book"
              : key === "settings"
                ? "settings"
              : "future",
    );

  function submitCollection(event) {
    event.preventDefault();
    const result = createCollection(collectionName);
    if (!result.ok) {
      setCollectionError(result.error);
      return;
    }
    setCollectionName("");
    setCollectionError("");
  }

  function confirmRecipeRemoval() {
    if (!recipeToRemove) return;
    removeRecipe(recipeToRemove.id);
    if (selectedRecipeId === recipeToRemove.id) setSelectedRecipeId(null);
    setRecipeToRemove(null);
  }

  function addMissingIngredients(recipe, missingIngredients) {
    const linkedItems = shoppingItems.filter(
      (item) => Number(item.recipeQuantities?.[recipe.id]) > 0,
    );
    const desired = linkedItems.map((item) => ({
      name: item.name,
      quantity: Number(item.recipeQuantities[recipe.id]),
      unit: item.unit,
      checked: false,
    }));
    const addedNames = [];

    missingIngredients.forEach((ingredient) => {
      if (linkedItems.some((item) => ingredientMatches(ingredient, item.name))) return;
      const { quantity, unit } = recipeShoppingQuantity(recipe, ingredient);
      desired.push(
        matchListedUnit({ name: ingredient, quantity, unit, checked: false }, shoppingItems),
      );
      addedNames.push(ingredient);
    });

    const result = syncRecipeItems(recipe.id, desired);
    if (!result.ok) {
      setShoppingNotice({
        message: "Não foi possível adicionar os ingredientes. Verifica as quantidades.",
        type: "error",
      });
      return;
    }
    setShoppingNotice({
      message: `Adicionados à lista de compras: ${addedNames.join(", ")}.`,
      type: "success",
    });
  }

  if (cookingRecipe) {
    return <CookMode
        recipe={cookingRecipe}
        onExit={() => setCookingRecipe(null)}
        onHome={() => go("dashboard")}
      />;
  }

  if (selectedRecipe) {
    const cookBlocker = cookModeBlocker(
      selectedRecipe,
      ingredientOverlap(selectedRecipe, products),
    );
    const missingIngredients = ingredientOverlap(selectedRecipe, products).missing;
    const linkedMissingIngredients = missingIngredients.filter((ingredient) =>
      shoppingItems.some(
        (item) =>
          Number(item.recipeQuantities?.[selectedRecipe.id]) > 0 &&
          ingredientMatches(ingredient, item.name),
      ),
    );
    const ingredientsToAdd = missingIngredients.filter(
      (ingredient) => !linkedMissingIngredients.includes(ingredient),
    );
    return (
      <section
        className="screen pantry recipe-book-details"
        data-testid="recipe-book-details"
      >
        <header className="sub-head">
          <button
            aria-label="Voltar ao livro de receitas"
            onClick={() => setSelectedRecipeId(null)}
          >
            <ChevronLeft size={20} />
          </button>
          <div className="pantry-heading">
            <strong>{selectedRecipe.name}</strong>
            <small data-testid={`preparation-count-${selectedRecipe.name}`}>
              Preparada {selectedRecipe.preparationCount || 0} vezes
            </small>
          </div>
        </header>
        <RecipeImage
          key={selectedRecipe.image}
          src={selectedRecipe.image}
          alt={selectedRecipe.name}
          className="recipe-image-detail"
          testId={`recipe-image-${selectedRecipe.name}`}
        />
        <div
          className="recipe-detail-summary"
          data-testid={`recipe-detail-${selectedRecipe.name}`}
        >
          <p>Origem: {sourceLabel(selectedRecipe.source)}</p>
          {selectedRecipe.preparationTime && (
            <p data-testid={`recipe-preparation-time-${selectedRecipe.name}`}>
              Tempo de preparação: {selectedRecipe.preparationTime} min
            </p>
          )}
          {selectedRecipe.servings && (
            <p data-testid={`recipe-servings-${selectedRecipe.name}`}>
              Porções: {selectedRecipe.servings}
            </p>
          )}
        </div>
        {selectedRecipe.ingredientQuantities && (
          <div
            className="recipe-ingredients"
            data-testid={`recipe-quantities-${selectedRecipe.name}`}
          >
            <h2>Ingredientes</h2>
            {selectedRecipe.ingredients.map((ingredient) => (
              <div className="recipe-ingredient" key={ingredient}>
                <span>{ingredient}</span>
                <small>{selectedRecipe.ingredientQuantities[ingredient]}</small>
              </div>
            ))}
          </div>
        )}
        {missingIngredients.length > 0 && (
          <button
            type="button"
            className="outline recipe-book-add-missing"
            data-testid={`recipe-book-add-missing-${selectedRecipe.name}`}
            disabled={!ingredientsToAdd.length}
            onClick={() => addMissingIngredients(selectedRecipe, ingredientsToAdd)}
          >
            <ShoppingCart size={18} />
            {ingredientsToAdd.length
              ? `Adicionar ingredientes em falta (${ingredientsToAdd.length})`
              : "Ingredientes em falta já adicionados"}
          </button>
        )}
        {selectedRecipe.steps && (
          <div
            className="recipe-steps"
            data-testid={`recipe-steps-${selectedRecipe.name}`}
          >
            <h2>Preparação</h2>
            <ol>
              {selectedRecipe.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}
        <button
          type="button"
          className="primary cook-start"
          data-testid={`cook-mode-start-${selectedRecipe.name}`}
          disabled={Boolean(cookBlocker)}
          onClick={() => !cookBlocker && setCookingRecipe(selectedRecipe)}
        >
          <Play size={18} /> Cozinhar (Cook Mode)
        </button>
        {cookBlocker && (
          <small className="cook-unavailable" data-testid={`cook-mode-blocked-${selectedRecipe.name}`}>
            {selectedRecipe.steps?.length
              ? cookBlocker
              : "Esta receita foi guardada sem passos de preparação. Remove-a e volta a guardá-la a partir de Receitas."}
          </small>
        )}
        <button
          className="outline"
          type="button"
          data-testid={`mark-prepared-${selectedRecipe.name}`}
          onClick={() => markPrepared(selectedRecipe.id)}
        >
          Marcar como preparada
        </button>
        <button
          className="outline"
          type="button"
          data-testid={`remove-recipe-${selectedRecipe.name}`}
          onClick={() => setRecipeToRemove(selectedRecipe)}
        >
          Remover do livro
        </button>
        <RecipeRemovalDialog
          recipe={recipeToRemove}
          onCancel={() => setRecipeToRemove(null)}
          onConfirm={confirmRecipeRemoval}
        />
        {shoppingNotice && (
          <div
            className={`save-recipe-toast ${shoppingNotice.type === "error" ? "recipe-book-shopping-error" : ""}`}
            role={shoppingNotice.type === "error" ? "alert" : "status"}
            data-testid="recipe-book-shopping-notice"
          >
            {shoppingNotice.type === "success" && <CheckCircle2 size={18} />}
            <span>{shoppingNotice.message}</span>
          </div>
        )}
        <BottomNav current="book" onNavigate={navigate} />
      </section>
    );
  }

  return (
    <section className="screen pantry recipe-book" data-testid="recipe-book-page">
      <header className="sub-head">
        <button aria-label="Voltar ao painel" onClick={() => go("dashboard")}>
          <ChevronLeft size={20} />
        </button>
        <div className="pantry-heading">
          <strong>Livro de receitas</strong>
          <small>{recipes.length} guardadas</small>
        </div>
      </header>

      {selectedCollection ? (
        <div data-testid={`collection-${selectedCollection.name}`}>
          <button
            className="recipe-book-back"
            type="button"
            onClick={() => setSelectedCollectionId(null)}
          >
            <ChevronLeft size={17} />
            Voltar ao livro
          </button>
          <h2 className="recipe-book-section-title">{selectedCollection.name}</h2>
          {(selectedCollection.recipeIds || []).length === 0 && (
            <p
              className="collection-empty-state"
              data-testid={`collection-empty-${selectedCollection.name}`}
            >
              Esta coleção ainda não tem receitas.
            </p>
          )}
          {(selectedCollection.recipeIds || []).map((recipeId) => {
            const recipe = recipes.find((item) => item.id === recipeId);
            return recipe ? (
              <div className="recipe-book-card collection-recipe-card" key={recipe.id}>
                <button
                  type="button"
                  className="collection-recipe-title"
                  data-testid={`collection-recipe-${recipe.name}`}
                  onClick={() => setSelectedRecipeId(recipe.id)}
                >
                  <strong>{recipe.name}</strong>
                  <small>{sourceLabel(recipe.source)} · Abrir receita</small>
                </button>
                <button
                  type="button"
                  className="outline danger-outline collection-remove-action"
                  data-testid={`remove-from-collection-${recipe.name}`}
                  onClick={() =>
                    removeRecipeFromCollection(recipe.id, selectedCollection.id)
                  }
                >
                  <Trash2 size={16} />
                  Remover da coleção
                </button>
              </div>
            ) : null;
          })}
        </div>
      ) : selectedFolder ? (
        <div data-testid={`folder-${selectedFolder.name}`}>
          <button
            className="recipe-book-back"
            type="button"
            onClick={() => setSelectedFolderId(null)}
          >
            <ChevronLeft size={17} />
            Voltar ao livro
          </button>
          <h2 className="recipe-book-section-title">{selectedFolder.name}</h2>
          {(selectedFolder.recipeIds || []).map((recipeId) => {
            const recipe = recipes.find((item) => item.id === recipeId);
            return recipe ? (
              <button
                className="recipe-book-card"
                type="button"
                data-testid={`folder-recipe-${recipe.name}`}
                key={recipe.id}
                onClick={() => setSelectedRecipeId(recipe.id)}
              >
                {recipe.name}
              </button>
            ) : null;
          })}
        </div>
      ) : (
        <>
          {recipes.length === 0 ? (
            <div className="recipe-book-empty" data-testid="recipe-book-empty">
              <p>O teu livro de receitas está vazio.</p>
              <button
                className="primary"
                data-testid="discover-recipes"
                onClick={() => go("recipes")}
              >
                <Search size={17} />
                Descobrir receitas
              </button>
            </div>
          ) : (
            <div className="recipe-book-list" data-testid="recipe-book-list">
              {recipes.map((recipe) => {
                const recipeCollections = collections.filter((collection) =>
                  (collection.recipeIds || []).includes(recipe.id),
                );
                const recipeFolders = folders.filter((folder) =>
                  (folder.recipeIds || []).includes(recipe.id),
                );
                return (
                  <div className="recipe-book-card" key={recipe.id}>
                    <button
                      type="button"
                      data-testid={`saved-recipe-${recipe.name}`}
                      onClick={() => setSelectedRecipeId(recipe.id)}
                    >
                      <strong>{recipe.name}</strong>
                      <small>
                        {sourceLabel(recipe.source)} ·{" "}
                        <span data-testid={`preparation-count-${recipe.name}`}>
                          Preparada {recipe.preparationCount || 0} vezes
                        </span>
                      </small>
                    </button>
                    {(recipeCollections.length > 0 || recipeFolders.length > 0) && (
                      <div className="recipe-memberships">
                        {recipeCollections.length > 0 && (
                          <small
                            className="recipe-membership"
                            data-testid={`recipe-collections-${recipe.name}`}
                          >
                            <strong>Coleções:</strong>{" "}
                            {recipeCollections.map((collection) => collection.name).join(", ")}
                          </small>
                        )}
                        {recipeFolders.length > 0 && (
                          <small
                            className="recipe-membership"
                            data-testid={`recipe-folders-${recipe.name}`}
                          >
                            <strong>Pastas:</strong>{" "}
                            {recipeFolders.map((folder) => folder.name).join(", ")}
                          </small>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="outline danger-outline"
                      aria-label={`Remover ${recipe.name} do livro`}
                      data-testid={`remove-recipe-${recipe.name}`}
                      onClick={() => setRecipeToRemove(recipe)}
                    >
                      <Trash2 size={16} /> Remover do livro
                    </button>
                    {collections.length > 0 && (
                      <select
                        aria-label={`Adicionar ${recipe.name} à coleção`}
                        data-testid={`collection-select-${recipe.name}`}
                        defaultValue=""
                        onChange={(event) => {
                          if (event.target.value) {
                            addRecipeToCollection(recipe.id, event.target.value);
                          }
                        }}
                      >
                        <option value="">Adicionar à coleção</option>
                        {collections.map((collection) => (
                          <option key={collection.id} value={collection.id}>
                            {collection.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {folders.length > 0 && (
                      <select
                        aria-label={`Adicionar ${recipe.name} à pasta`}
                        data-testid={`folder-select-${recipe.name}`}
                        defaultValue=""
                        onChange={(event) => {
                          if (event.target.value) {
                            addRecipeToFolder(recipe.id, event.target.value);
                          }
                        }}
                      >
                        <option value="">Adicionar à pasta</option>
                        {folders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form className="recipe-book-form" onSubmit={submitCollection}>
            <FolderPlus size={18} />
            <input
              data-testid="collection-name"
              aria-label="Nome da coleção"
              aria-invalid={collectionError ? "true" : "false"}
              value={collectionName}
              onChange={(event) => {
                setCollectionName(event.target.value);
                if (collectionError) setCollectionError("");
              }}
              placeholder="Nova coleção"
            />
            {collectionError && (
              <small role="alert" data-testid="collection-validation">
                {collectionError}
              </small>
            )}
            <button
              type="submit"
              data-testid="create-collection"
              className="outline"
            >
              Criar coleção
            </button>
          </form>
          {collections.map((collection) => (
            <div
              className="recipe-group"
              data-testid={`collection-${collection.name}`}
              key={collection.id}
            >
              <button
                type="button"
                data-testid={`open-collection-${collection.name}`}
                onClick={() => setSelectedCollectionId(collection.id)}
              >
                {collection.name}
              </button>
              <button
                type="button"
                aria-label={`Eliminar coleção ${collection.name}`}
                data-testid={`delete-collection-${collection.name}`}
                onClick={() => deleteCollection(collection.id)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}

          <form
            className="recipe-book-form folder-form"
            onSubmit={(event) => {
              event.preventDefault();
              const result = createFolder(folderName);
              if (!result.ok) {
                setFolderError(result.error);
                return;
              }
              setFolderName("");
              setFolderError("");
            }}
          >
            <input
              data-testid="folder-name"
              aria-label="Nome da pasta"
              aria-invalid={folderError ? "true" : "false"}
              value={folderName}
              onChange={(event) => setFolderName(event.target.value)}
              placeholder="Nova pasta"
            />
            {folderError && (
              <small role="alert" data-testid="folder-validation">
                {folderError}
              </small>
            )}
            <button type="submit" data-testid="create-folder" className="outline">
              Criar pasta
            </button>
          </form>
          {folders.map((folder) => (
            <div className="recipe-group" key={folder.id}>
              <button
                type="button"
                data-testid={`folder-${folder.name}`}
                aria-label={`Abrir pasta ${folder.name}`}
                onClick={() => setSelectedFolderId(folder.id)}
              >
                {folder.name}
              </button>
              <button
                type="button"
                aria-label={`Eliminar pasta ${folder.name}`}
                data-testid={`delete-folder-${folder.name}`}
                onClick={() => deleteFolder(folder.id)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </>
      )}

      <BottomNav current="book" onNavigate={navigate} />
      <RecipeRemovalDialog
        recipe={recipeToRemove}
        onCancel={() => setRecipeToRemove(null)}
        onConfirm={confirmRecipeRemoval}
      />
    </section>
  );
}
