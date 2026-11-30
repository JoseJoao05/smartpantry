import React, { useEffect,useMemo, useState } from "react";
import { ChefHat, ChevronLeft, Search, Sparkles, ShoppingCart, X, FolderPlus, CheckCircle2 } from "lucide-react";
import { BottomNav } from "../components/UI";
import { RecipeImage } from "../components/RecipeImage";
import { useHousehold } from "../context/HouseholdContext";
import { usePantry } from "../context/PantryContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { useRecipeBook } from "../context/RecipeBookContext";
import { daysUntil, isExpiringSoon } from "../services/pantryStorage";
import { sourceLabel } from "../services/recipeBookStorage";
import { dietLabel } from "../services/profileStorage";
import { requestAiRecipe } from "../services/sousChefService";
import {
  containsRestrictedIngredient,
  findPantryProduct,
  findProfileConflicts,
  profileRestrictions,
  ingredientMatches,
  ingredientOverlap,
  isCompatibleWithDiet,
  loadRecipes,
  normalizeIngredientName,
} from "../services/recipeService";

function usesExpiringProduct(recipe, products) {
  const expiring = products.filter((product) => isExpiringSoon(product));
  return recipe.ingredients.some((ingredient) => findPantryProduct(ingredient, expiring));
}

function productExpiryLabel(product) {
  const days = daysUntil(product.expiresAt);
  if (days === null) return "Sem validade";
  if (days < 0) return `Expirado há ${Math.abs(days)} ${Math.abs(days) === 1 ? "dia" : "dias"}`;
  if (days === 0) return "Expira hoje";
  if (days === 1) return "Expira amanhã";
  return `Expira em ${days} dias`;
}

function SaveRecipePicker({
  recipe,
  collections,
  newCollectionName,
  error,
  onClose,
  onSaveToMain,
  onSaveToCollection,
  onNewCollectionNameChange,
  onCreateCollection,
}) {
  if (!recipe) return null;

  return (
    <div
      className="save-recipe-backdrop"
      data-testid="save-recipe-picker"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="save-recipe-panel"
        role="dialog"
        aria-modal="true"
        aria-label={`Guardar ${recipe.name}`}
      >
        <div className="save-recipe-title">
          <div>
            <strong>Guardar “{recipe.name}”</strong>
            <small>Escolhe uma coleção</small>
          </div>
          <button
            type="button"
            aria-label="Fechar"
            data-testid="save-recipe-picker-close"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <button
          type="button"
          className="save-recipe-option"
          data-testid={`save-recipe-main-${recipe.name}`}
          onClick={onSaveToMain}
        >
          Livro principal
        </button>

        {collections.map((collection) => (
          <button
            type="button"
            className="save-recipe-option"
            data-testid={`save-recipe-collection-${collection.name}`}
            key={collection.id}
            onClick={() => onSaveToCollection(collection.id)}
          >
            {collection.name}
          </button>
        ))}

        <form
          className="save-recipe-create"
          onSubmit={onCreateCollection}
        >
          <label htmlFor="save-recipe-new-collection">
            <FolderPlus size={16} />
            Criar nova coleção
          </label>
          <div className="save-recipe-create-row">
            <input
              id="save-recipe-new-collection"
              data-testid="save-recipe-new-collection"
              value={newCollectionName}
              aria-invalid={error ? "true" : "false"}
              onChange={(event) => onNewCollectionNameChange(event.target.value)}
              placeholder="Nome da coleção"
              autoComplete="off"
              autoFocus
            />
            <button type="submit" data-testid="save-recipe-create-collection">
              Criar
            </button>
          </div>
          {error && (
            <small role="alert" data-testid="save-recipe-validation">
              {error}
            </small>
          )}
        </form>
      </div>
    </div>
  );
}

export function Recipes({ go }) {
  const { activeProfile, profiles, switchProfile } = useHousehold();
  const { products } = usePantry();
  const { items, addItem } = useShoppingList();
  const {
    recipes: savedRecipes,
    collections,
    saveRecipe,
    saveRecipeInCollection,
    createCollectionWithRecipe,
  } = useRecipeBook();
  const [query, setQuery] = useState("");
  // Produto da despensa escolhido: mostra as receitas que têm esse ingrediente.
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState(null);
  const [addedRecipeId, setAddedRecipeId] = useState(null);
  const [selectedAiIngredients, setSelectedAiIngredients] = useState([]);
  const [aiRecipe, setAiRecipe] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  // Nomes das receitas de IA já mostradas, para "Gerar outra receita" não repetir.
  const [previousAiRecipes, setPreviousAiRecipes] = useState([]);
  const [savePickerRecipe, setSavePickerRecipe] = useState(null);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [savePickerError, setSavePickerError] = useState("");
  const [saveNotification, setSaveNotification] = useState("");
  const [serviceResult, setServiceResult] = useState({ recipes:[], unavailable: false, loading: true });

  useEffect(() => {
    if (!saveNotification) return undefined;
    const timer = setTimeout(() => setSaveNotification(""), 3000);
    return () => clearTimeout(timer);
  }, [saveNotification]);

  useEffect(() => {
    let cancelled = false;
      setServiceResult((s) => ({ ...s, loading: true }));
    const timer = setTimeout(async () => {
      try {
        const recipes = await loadRecipes(query, { all: Boolean(selectedProduct) });
        if (!cancelled) setServiceResult({ recipes, unavailable:false, loading: false });
      } catch (error) {
        console.error("SmartPantry: recipe service unavailable", error);
      if (!cancelled) setServiceResult({ recipes: [], unavailable: true, loading: false });
      }
    }, query.trim() ? 400 : 0); 
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, selectedProduct]);

  // Nomes dos produtos da despensa, sem repetidos (o mesmo produto pode existir em vários locais).
  const pantryNames = useMemo(() => {
    const seen = new Set();
    return products
      .map((product) => String(product.name || "").trim())
      .filter((name) => {
        const key = name.toLowerCase();
        if (!name || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.localeCompare(b, "pt"));
  }, [products]);

  const recipes = useMemo(
    () =>
      serviceResult.recipes
        .map((recipe) => ({
          ...recipe,
          overlap: ingredientOverlap(recipe, products),
          usesExpiringProduct: usesExpiringProduct(recipe, products),
        }))
        .sort(
          (first, second) =>
            Number(second.usesExpiringProduct) -
              Number(first.usesExpiringProduct) ||
            second.overlap.percentage - first.overlap.percentage,
        ),
    [serviceResult, products],
  );
  // Alergias e alimentos excluídos do perfil ativo: receitas com estes ingredientes não aparecem.
  const restricted = [
    ...(activeProfile?.excluded ?? []),
    ...(activeProfile?.allergies ?? []),
  ];
  const normalizedQuery = query.trim().toLowerCase();
  const normalizedIngredientQuery = normalizeIngredientName(normalizedQuery);
  const visible = recipes.filter(
    (recipe) =>
      !containsRestrictedIngredient(recipe, restricted) &&
      isCompatibleWithDiet(recipe, activeProfile?.diet) &&
      (!selectedProduct ||
        recipe.ingredients.some((ingredient) => ingredientMatches(ingredient, selectedProduct))) &&
      (!normalizedQuery ||
        recipe.name.toLowerCase().includes(normalizedQuery) ||
        recipe.ingredients.some((ingredient) =>
          normalizeIngredientName(ingredient).includes(normalizedIngredientQuery),
        )),
  );
  const activeRestrictions = profileRestrictions(activeProfile);
  const aiRecipeWithOverlap = aiRecipe
    ? {
        ...aiRecipe,
        overlap: ingredientOverlap(aiRecipe, products),
        conflicts: findProfileConflicts(aiRecipe, activeProfile),
      }
    : null;
  const aiConflicts = aiRecipeWithOverlap?.conflicts ?? [];

  // Ao mudar de perfil, a receita anterior (outras porções/restrições) deixa de valer.
  useEffect(() => {
    setAiRecipe(null);
    setAiError("");
    setPreviousAiRecipes([]);
  }, [activeProfile?.id]);
  const selectedRecipe =
    visible.find((recipe) => recipe.id === selectedRecipeId) ||
    (selectedRecipeId === aiRecipeWithOverlap?.id
      ? aiRecipeWithOverlap
      : null);

  function toggleAiIngredient(name) {
    setPreviousAiRecipes([]); // outros ingredientes: começa de novo
    setSelectedAiIngredients((selected) =>
      selected.includes(name)
        ? selected.filter((item) => item !== name)
        : [...selected, name],
    );
  }

  /** Gera uma receita. Com `another`, pede uma diferente das já mostradas e substitui a atual. */
  async function generateAiRecipe({ another = false, retry = false } = {}) {
    if (!activeProfile || !selectedAiIngredients.length || aiLoading) return;
    // "Tentar novamente" repete o último pedido (com as mesmas receitas a evitar).
    const previousRecipes = retry
      ? previousAiRecipes
      : another && aiRecipe
        ? [...previousAiRecipes, aiRecipe.name]
        : [];
    setPreviousAiRecipes(previousRecipes);
    setAiLoading(true);
    setAiError("");
    setAiRecipe(null);
    try {
      const selectedNames = new Set(selectedAiIngredients);
      const selectedProducts = products
        .filter((product) =>
          selectedNames.has(String(product.name || "").trim()),
        )
        .map((product) => ({
          name: product.name,
          quantity: product.quantity,
          unit: product.unit,
          priority: isExpiringSoon(product),
        }));
      // A despensa só é lida: gerar (ou falhar) nunca altera quantidades.
      const recipe = await requestAiRecipe({
        profile: {
          name: activeProfile.name,
          servings: Number(activeProfile.servings),
          diet: dietLabel(activeProfile.diet),
          allergies: activeRestrictions.allergies,
          excluded: activeRestrictions.excluded,
        },
        pantry: selectedProducts,
        selectedIngredients: selectedAiIngredients,
        previousRecipes,
      });
      setAiRecipe(recipe);
    } catch (error) {
      console.error("SmartPantry: Sous-Chef request failed", error);
      setAiError(error.message || "O Sous-Chef está temporariamente indisponível. Tenta mais tarde.");
    } finally {
      setAiLoading(false);
    }
  }
  function addMissingIngredients(recipe) {
    // Não duplica ingredientes já na lista, mesmo com outra unidade ou noutra língua (ex.: "Leite").
    const inList = new Set(items.map((item) => normalizeIngredientName(item.name)));
    recipe.overlap.missing
      .filter((ingredient) => !inList.has(normalizeIngredientName(ingredient)))
      .forEach((ingredient) => {
        addItem({ name: ingredient, quantity: 1, unit: "un", checked: false });
      });
    setAddedRecipeId(recipe.id);
  }
  function isRecipeSaved(recipe) {
    return savedRecipes.some(
      (saved) =>
        saved.id === recipe.id ||
        saved.name.toLowerCase() === recipe.name.toLowerCase(),
    );
  }
  function toggleRecipeSaved(recipe) {
    // Receita que não respeita o perfil (alergias, excluídos, dieta) não pode ser guardada.
    if (recipe.source === "AI" && findProfileConflicts(recipe, activeProfile).length) return;
    const saved = savedRecipes.find(
      (item) =>
        item.id === recipe.id ||
        item.name.toLowerCase() === recipe.name.toLowerCase(),
    );
    if (saved) {
      setSavePickerRecipe(saved);
      setSavePickerError("");
      return;
    }

    const recipeToSave = {
      ...recipe,
      source: recipe.source === "AI" ? "AI" : "Catalog",
    };
    saveRecipe(recipeToSave);
    setSavePickerRecipe(recipeToSave);
    setSavePickerError("");
    setSaveNotification("");
  }
  function closeSavePicker() {
    setSavePickerRecipe(null);
    setNewCollectionName("");
    setSavePickerError("");
  }

  function saveToCollection(collectionId) {
    saveRecipeInCollection(savePickerRecipe, collectionId);
    const collectionName = collections.find(
      (collection) => collection.id === collectionId,
    )?.name;
    setSaveNotification(
      `Receita guardada na coleção “${collectionName || ""}”.`,
    );
    closeSavePicker();
  }

  function saveToMainBook() {
    setSaveNotification(
      `Receita “${savePickerRecipe.name}” guardada no livro principal.`,
    );
    closeSavePicker();
  }

  function createCollectionForRecipe(event) {
    event.preventDefault();
    const name = newCollectionName.trim();
    if (!name) {
      setSavePickerError("O nome da coleção é obrigatório.");
      return;
    }
    if (
      collections.some(
        (collection) =>
          collection.name.trim().toLowerCase() === name.toLowerCase(),
      )
    ) {
      setSavePickerError("Já existe uma coleção com esse nome.");
      return;
    }
    createCollectionWithRecipe(name, savePickerRecipe);
    setSaveNotification(
      `Receita guardada na nova coleção “${name}”.`,
    );
    closeSavePicker();
  }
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

  if (selectedRecipe) {
    const isSaved = isRecipeSaved(selectedRecipe);
    const detailSource =
      selectedRecipe.source === "AI" ? "AI" : "Catalog";
    return (
      <section className="screen recipes recipe-detail">
        <header className="sub-head">
          <button
            aria-label="Voltar às receitas"
            onClick={() => setSelectedRecipeId(null)}
          >
            <ChevronLeft size={20} />
          </button>
          <div className="recipe-detail-heading">
            <strong>{selectedRecipe.name}</strong>
            <small>Detalhe da receita</small>
          </div>
        </header>
        <RecipeImage
          key={selectedRecipe.image}
          src={selectedRecipe.image}
          alt={selectedRecipe.name}
          className="recipe-image-detail"
          testId={`recipe-image-${selectedRecipe.name}`}
        />
        <div className="recipe-detail-summary">
          <p className="eyebrow">Ingredientes disponíveis</p>
          <strong className="recipe-overlap">
            {selectedRecipe.overlap?.percentage ?? 0}%
          </strong>
        </div>
        <div className="recipe-detail-meta">
          <span data-testid={`recipe-source-${selectedRecipe.name}`}>
            Origem: {sourceLabel(detailSource)}
          </span>
          {selectedRecipe.preparationTime && (
            <span data-testid={`recipe-preparation-time-${selectedRecipe.name}`}>
              {selectedRecipe.preparationTime} min
            </span>
          )}
          {selectedRecipe.servings && (
            <span data-testid={`recipe-servings-${selectedRecipe.name}`}>
              {selectedRecipe.servings} porções
            </span>
          )}
        </div>
        {selectedRecipe.ingredientQuantities && (
          <div
            className="recipe-quantities"
            data-testid={`recipe-quantities-${selectedRecipe.name}`}
          >
            {selectedRecipe.ingredients.map((ingredient) => (
              <span key={ingredient}>
                {ingredient}: {selectedRecipe.ingredientQuantities[ingredient]}
              </span>
            ))}
          </div>
        )}
        <div className="recipe-ingredients" data-testid="recipe-ingredients">
          <h2>Ingredientes</h2>
          {selectedRecipe.ingredients.map((ingredient) => {
            const product = findPantryProduct(ingredient, products);
            const available = Boolean(product);
            const expiryStatus = available ? productExpiryLabel(product) : null;
            const expired = available && daysUntil(product.expiresAt) !== null &&
              daysUntil(product.expiresAt) < 0;
            return (
              <div
                className={`recipe-ingredient ${available ? "in-stock" : "missing"} ${expired ? "expired" : ""}`}
                data-testid={`${available ? "in-stock" : "missing"}-${ingredient}`}
                key={ingredient}
              >
                <span>{ingredient}</span>
                <small>
                  {available ? (
                    <span className="recipe-product-status">
                      <b>{product.quantity} {product.unit}</b>
                      <em>{expiryStatus}</em>
                    </span>
                  ) : "Sem stock"}
                </small>
              </div>
            );
          })}
        </div>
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
          className={isSaved ? "outline" : "primary"}
          data-testid={`bookmark-${selectedRecipe.name}`}
          aria-label={`Guardar ou remover ${selectedRecipe.name} no livro`}
          aria-pressed={isSaved}
          type="button"
          disabled={Boolean(selectedRecipe.conflicts?.length)}
          onClick={() => toggleRecipeSaved({ ...selectedRecipe, source: detailSource })}
        >
          {isSaved ? "Guardado no livro" : "Guardar no livro de receitas"}
        </button>
        {saveNotification && (
          <div
            className="save-recipe-toast"
            role="status"
            data-testid="save-recipe-toast"
          >
            <CheckCircle2 size={18} />
            <span>{saveNotification}</span>
          </div>
        )}
        <SaveRecipePicker
          recipe={savePickerRecipe}
          collections={collections}
          newCollectionName={newCollectionName}
          error={savePickerError}
          onClose={closeSavePicker}
          onSaveToMain={saveToMainBook}
          onSaveToCollection={saveToCollection}
          onNewCollectionNameChange={(value) => {
            setNewCollectionName(value);
            if (savePickerError) setSavePickerError("");
          }}
          onCreateCollection={createCollectionForRecipe}
        />
        <BottomNav current="recipes" onNavigate={navigate} />
      </section>
    );
  }

  return (
    <section className="screen recipes">
      <header className="sub-head recipes-sub-head">
        <button
          aria-label="Voltar ao painel"
          onClick={() => go("dashboard")}
        >
          <ChevronLeft size={20} />
        </button>
        <div className="pantry-heading">
          <strong>Receitas</strong>
          <small>
            {visible.length} {visible.length === 1 ? "receita" : "receitas"}
          </small>
        </div>
        <ChefHat size={24} aria-hidden="true" />
        <button aria-label="Lista de compras" data-testid="shopping-list-icon" onClick={() => go("shopping")}><ShoppingCart size={20} /></button>
      </header>
      <p className="recipes-intro">
        Encontra receitas com os ingredientes que já tens na despensa.
      </p>

      <div className="search-box">
        <Search size={17} />
        <input
          data-testid="recipe-search"
          aria-label="Pesquisar receitas"
          placeholder="Pesquisar receitas"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {pantryNames.length > 0 && (
        <div className="pantry-filter" data-testid="pantry-filter">
          <small>Receitas com um produto da despensa:</small>
          <div className="chips">
            {pantryNames.map((name) => (
              <button
                type="button"
                key={name}
                className={`chip pantry-filter-chip ${selectedProduct === name ? "active" : ""}`}
                aria-pressed={selectedProduct === name}
                data-testid={`pantry-filter-${name}`}
                onClick={() => setSelectedProduct((current) => (current === name ? null : name))}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="recipe-list" data-testid="recipe-list">
        <section
          className="ai-recipe-panel"
          data-testid="sous-chef-screen"
          aria-labelledby="sous-chef-heading"
        >
          <h2 id="sous-chef-heading">Sous-Chef com IA</h2>
          {activeProfile ? (
            <div className="ai-profile" data-testid="ai-profile-summary">
              <p data-testid="ai-active-profile">
                Perfil ativo: <strong>{activeProfile.name}</strong> ·{" "}
                <span data-testid="ai-profile-servings">{activeProfile.servings} porções</span>
              </p>
              <p data-testid="ai-profile-diet">Dieta: {dietLabel(activeProfile.diet)}</p>
              <p data-testid="ai-profile-allergies">
                Alergias:{" "}
                {activeRestrictions.allergies.length
                  ? activeRestrictions.allergies.join(", ")
                  : "nenhuma"}
              </p>
              <p data-testid="ai-profile-excluded">
                Excluídos:{" "}
                {activeRestrictions.excluded.length
                  ? activeRestrictions.excluded.join(", ")
                  : "nenhum"}
              </p>
              {profiles.length > 1 && (
                <div className="chips" role="group" aria-label="Mudar de perfil">
                  {profiles.map((profile) => (
                    <button
                      type="button"
                      key={profile.id}
                      className={`chip pantry-filter-chip ${profile.id === activeProfile.id ? "active" : ""}`}
                      aria-pressed={profile.id === activeProfile.id}
                      data-testid={`ai-switch-profile-${profile.name}`}
                      disabled={aiLoading}
                      onClick={() => switchProfile(profile.id)}
                    >
                      {profile.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p>Cria um perfil para gerar uma receita personalizada.</p>
          )}
          {pantryNames.length ? (
            <div
              className="chips"
              role="group"
              aria-label="Ingredientes para a receita de IA"
            >
              {pantryNames.map((name) => {
                const selected = selectedAiIngredients.includes(name);
                return (
                  <button
                    type="button"
                    key={name}
                    className={`chip pantry-filter-chip ${selected ? "active" : ""}`}
                    aria-pressed={selected}
                    data-testid={`ai-ingredient-${name}`}
                    onClick={() => toggleAiIngredient(name)}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="empty-alert" data-testid="ai-empty-pantry">
              Primeiro precisas de adicionar produtos à despensa para gerar uma receita.
            </p>
          )}
          <button
            type="button"
            className="outline"
            data-testid="generate-ai-recipe"
            disabled={!activeProfile || !selectedAiIngredients.length || aiLoading}
            onClick={() => generateAiRecipe()}
          >
            {aiLoading ? "A gerar receita..." : "Gerar receita com IA"}
          </button>
          {aiLoading && (
            <div className="ai-loading" role="status" data-testid="ai-recipe-loading">
              <span className="ai-spinner" aria-hidden="true" />
              O Sous-Chef está a preparar a receita…
            </div>
          )}
          {aiError && !aiLoading && (
            <div className="empty-alert ai-error" role="alert" data-testid="ai-recipe-error">
              <span>{aiError}</span>
              <button
                type="button"
                className="outline"
                data-testid="ai-retry"
                onClick={() => generateAiRecipe({ retry: true })}
              >
                Tentar novamente
              </button>
            </div>
          )}
        </section>
        {aiRecipe && (
          <div className="recipe-card-wrapper">
            {aiRecipe.omittedSelectedIngredients.length > 0 && (
              <div
                className="empty-alert ai-omitted"
                role="status"
                data-testid="ai-recipe-omitted-ingredients"
              >
                A IA não incluiu estes ingredientes selecionados:{" "}
                {aiRecipe.omittedSelectedIngredients.join(", ")}. A receita é apresentada
                mesmo assim.
              </div>
            )}
            {aiConflicts.length > 0 && (
              <div className="empty-alert ai-conflict" role="alert" data-testid="ai-recipe-conflict">
                <strong>Esta receita não respeita o perfil {activeProfile?.name}:</strong>
                <ul>
                  {aiConflicts.map(({ ingredient, type, restriction }) => (
                    <li key={ingredient} data-testid={`ai-conflict-${ingredient}`}>
                      {type === "allergy"
                        ? `“${ingredient}” entra em conflito com a alergia “${restriction}”.`
                        : type === "excluded"
                          ? `“${ingredient}” está nos ingredientes excluídos.`
                          : `“${ingredient}” não é compatível com a dieta ${dietLabel(restriction)}.`}
                    </li>
                  ))}
                </ul>
                <small>Não é possível guardar esta receita. Gera outra receita.</small>
              </div>
            )}
            <button
              type="button"
              className="recipe-card"
              data-testid={`recipe-${aiRecipe.name}`}
              onClick={() => setSelectedRecipeId(aiRecipe.id)}
            >
              <div className="recipe-card-top">
                <div>
                  <h2>{aiRecipe.name}</h2>
                  <small>{aiRecipe.ingredients.join(", ")}</small>
                </div>
                <strong data-testid={`recipe-source-${aiRecipe.name}`}>IA</strong>
              </div>
              <div
                className="ai-recipe-ingredients"
                aria-label="Disponibilidade dos ingredientes"
              >
                {aiRecipe.ingredients.map((ingredient) => {
                  const product = findPantryProduct(ingredient, products);
                  const available = Boolean(product);
                  return (
                    <div
                      className={`recipe-ingredient ${available ? "in-stock" : "missing"}`}
                      data-testid={`${available ? "in-stock" : "missing"}-${ingredient}`}
                      key={ingredient}
                    >
                      <span>{ingredient}</span>
                      <small>
                        {available
                          ? `${product.quantity} ${product.unit}`
                          : "Sem stock"}
                      </small>
                    </div>
                  );
                })}
              </div>
            </button>
            {aiRecipeWithOverlap.overlap.missing.length > 0 && (
              <button
                type="button"
                className="outline recipe-shopping-action"
                data-testid={`add-missing-${aiRecipe.name}`}
                onClick={() => addMissingIngredients(aiRecipeWithOverlap)}
              >
                {addedRecipeId === aiRecipe.id
                  ? "Ingredientes adicionados"
                  : "Adicionar ingredientes em falta"}
              </button>
            )}
            <button
              type="button"
              className="outline"
              data-testid={`bookmark-${aiRecipe.name}`}
              aria-pressed={isRecipeSaved(aiRecipe)}
              disabled={aiConflicts.length > 0}
              onClick={() => toggleRecipeSaved(aiRecipe)}
            >
              Guardar receita de IA
            </button>
            <button
              type="button"
              className={aiConflicts.length ? "primary" : "outline"}
              data-testid="generate-another-ai-recipe"
              disabled={aiLoading}
              onClick={() => generateAiRecipe({ another: true })}
            >
              Gerar outra receita
            </button>
          </div>
        )}
        {serviceResult.unavailable ? (
          <div
            className="empty-alert"
            role="alert"
            data-testid="recipe-service-unavailable"
          >
            O serviço de receitas está temporariamente indisponível. Tenta
            novamente mais tarde.
          </div>
                ) : serviceResult.loading && visible.length === 0 ? (
          <div className="empty-alert" data-testid="recipes-loading">
            A procurar receitas...
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-alert" data-testid="no-recipes-found">
            {selectedProduct
              ? `Nenhuma receita encontrada com ${selectedProduct}.`
              : "Nenhuma receita encontrada."}
          </div>

        ) : (
          visible.map((recipe) => (
            <div className="recipe-card-wrapper" key={recipe.id}>
              <button
                type="button"
                className="recipe-bookmark"
                data-testid={`bookmark-${recipe.name}`}
                aria-label={`Guardar ${recipe.name}`}
                aria-pressed={isRecipeSaved(recipe)}
                onClick={() => toggleRecipeSaved(recipe)}
              >
                {isRecipeSaved(recipe)
                  ? "★"
                  : "☆"}
              </button>
              <button
                className={`recipe-card ${
                  recipe.usesExpiringProduct ? "recipe-priority" : ""
                }`}
                data-testid={`recipe-${recipe.name}`}
                type="button"
                onClick={() => setSelectedRecipeId(recipe.id)}
              >
                <RecipeImage
                  key={recipe.image}
                  src={recipe.image}
                  alt={recipe.name}
                  className="recipe-image-card"
                  testId={`recipe-image-${recipe.name}`}
                />
                <div className="recipe-card-top">
                  <div>
                    <h2>{recipe.name}</h2>
                    <small>{recipe.ingredients.join(", ")}</small>
                    {recipe.usesExpiringProduct && (
                      <span
                        className="expiring-badge"
                        data-testid={`recipe-expiring-${recipe.name}`}
                        aria-label="Utiliza produtos a expirar"
                      >
                        <Sparkles size={14} /> Usa produtos a expirar
                      </span>
                    )}
                    {recipe.ingredients.some((ingredient) => {
                      const product = findPantryProduct(ingredient, products);
                      return product && isExpiringSoon(product);
                    }) && (
                      <span className="recipe-expiry-products" data-testid={`recipe-expiry-products-${recipe.name}`}>
                        {recipe.ingredients
                          .map((ingredient) => ({
                            ingredient,
                            product: findPantryProduct(ingredient, products),
                          }))
                          .filter(({ product }) => product && isExpiringSoon(product))
                          .map(({ ingredient, product }) => (
                            <small
                              className={daysUntil(product.expiresAt) < 0 ? "expired" : "soon"}
                              key={ingredient}
                            >
                              {ingredient}: {product.quantity} {product.unit} · {productExpiryLabel(product)}
                            </small>
                          ))}
                      </span>
                    )}
                  </div>
                  <strong
                    className="recipe-overlap"
                    data-testid={`overlap-${recipe.name}`}
                  >
                    {recipe.overlap.percentage}%
                  </strong>
                </div>
                <div className="recipe-progress" aria-hidden="true">
                  <span style={{ width: `${recipe.overlap.percentage}%` }} />
                </div>
              </button>
              {recipe.overlap.missing.length > 0 && (
                <button
                  className="outline recipe-shopping-action"
                  data-testid={`add-missing-${recipe.name}`}
                  type="button"
                  onClick={() => addMissingIngredients(recipe)}
                >
                  {addedRecipeId === recipe.id
                      ? "Ingredientes adicionados"
                      : "Adicionar ingredientes em falta"}
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <BottomNav current="recipes" onNavigate={navigate} />
      {saveNotification && (
        <div
          className="save-recipe-toast"
          role="status"
          data-testid="save-recipe-toast"
        >
          <CheckCircle2 size={18} />
          <span>{saveNotification}</span>
        </div>
      )}
      <SaveRecipePicker
        recipe={savePickerRecipe}
        collections={collections}
        newCollectionName={newCollectionName}
        error={savePickerError}
        onClose={closeSavePicker}
        onSaveToMain={saveToMainBook}
        onSaveToCollection={saveToCollection}
        onNewCollectionNameChange={(value) => {
          setNewCollectionName(value);
          if (savePickerError) setSavePickerError("");
        }}
        onCreateCollection={createCollectionForRecipe}
      />
    </section>
  );
}
