import React, { useState } from "react";
import { ChevronLeft, Search, FolderPlus, Trash2 } from "lucide-react";
import { BottomNav } from "../components/UI";
import { useRecipeBook } from "../context/RecipeBookContext";
import { sourceLabel } from "../services/recipeBookStorage";
import { RecipeImage } from "../components/RecipeImage";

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
  } = useRecipeBook();
  const [selectedRecipeId, setSelectedRecipeId] = useState(null);
  const [selectedCollectionId, setSelectedCollectionId] = useState(null);
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [collectionName, setCollectionName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [collectionError, setCollectionError] = useState("");
  const [folderError, setFolderError] = useState("");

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

  if (selectedRecipe) {
    return (
      <section className="screen pantry" data-testid="recipe-book-details">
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
          className="primary"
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
          onClick={() => {
            removeRecipe(selectedRecipe.id);
            setSelectedRecipeId(null);
          }}
        >
          Remover do livro
        </button>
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
            className="textlink"
            type="button"
            onClick={() => setSelectedCollectionId(null)}
          >
            Voltar ao livro
          </button>
          <h2>{selectedCollection.name}</h2>
          {(selectedCollection.recipeIds || []).length === 0 && (
            <p data-testid={`collection-empty-${selectedCollection.name}`}>
              Esta coleção não tem receitas.
            </p>
          )}
          {(selectedCollection.recipeIds || []).map((recipeId) => {
            const recipe = recipes.find((item) => item.id === recipeId);
            return recipe ? (
              <div className="recipe-book-card" key={recipe.id}>
                <button
                  type="button"
                  data-testid={`collection-recipe-${recipe.name}`}
                  onClick={() => setSelectedRecipeId(recipe.id)}
                >
                  {recipe.name}
                </button>
                <button
                  type="button"
                  data-testid={`remove-from-collection-${recipe.name}`}
                  onClick={() =>
                    removeRecipeFromCollection(recipe.id, selectedCollection.id)
                  }
                >
                  Remover da coleção
                </button>
              </div>
            ) : null;
          })}
        </div>
      ) : selectedFolder ? (
        <div data-testid={`folder-${selectedFolder.name}`}>
          <button
            className="textlink"
            type="button"
            onClick={() => setSelectedFolderId(null)}
          >
            Voltar ao livro
          </button>
          <h2>{selectedFolder.name}</h2>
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
              {recipes.map((recipe) => (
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
                  <button
                    type="button"
                    className="outline danger-outline"
                    aria-label={`Remover ${recipe.name} do livro`}
                    data-testid={`remove-recipe-${recipe.name}`}
                    onClick={() => removeRecipe(recipe.id)}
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
              ))}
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
            className="recipe-book-form"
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
            <button
              type="button"
              className="recipe-group"
              data-testid={`folder-${folder.name}`}
              aria-label={`Abrir pasta ${folder.name}`}
              key={folder.id}
              onClick={() => setSelectedFolderId(folder.id)}
            >
              {folder.name}
            </button>
          ))}
        </>
      )}

      <BottomNav current="book" onNavigate={navigate} />
    </section>
  );
}
