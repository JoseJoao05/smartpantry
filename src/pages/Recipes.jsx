import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChefHat, ChevronLeft, Play, Search, Sparkles, ShoppingCart, X, FolderPlus, CheckCircle2 } from "lucide-react";
import { BottomNav } from "../components/UI";
import { RecipeImage } from "../components/RecipeImage";
import { CookMode } from "../components/CookMode";
import { convertQuantity, cookModeBlocker, parseQuantity } from "../services/cookMode";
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

const CURATED_RECIPE_SUBSTITUTES = {
  espinafre: ["acelga"],
  acelga: ["espinafre"],
  manteiga: ["margarina"],
  margarina: ["manteiga"],
  leite: ["bebida de aveia", "bebida de soja"],
  "bebida de aveia": ["bebida de soja", "leite"],
  "bebida de soja": ["bebida de aveia", "leite"],
  azeite: ["óleo vegetal"],
  "óleo vegetal": ["azeite"],
};

function findPantrySubstitutes(ingredient, recipe, products, profile) {
  const candidates =
    CURATED_RECIPE_SUBSTITUTES[normalizeIngredientName(ingredient)] ?? [];
  const recipeQuantity = recipe.ingredientQuantities?.[ingredient] || "";
  const parsedQuantity = recipeQuantity ? parseQuantity(recipeQuantity) : null;
  if (recipeQuantity && !parsedQuantity) return [];

  return candidates.flatMap((candidate) => {
    const product = products.find(
      (item) =>
        ingredientMatches(candidate, item.name) &&
        Number(item.quantity) > 0 &&
        (daysUntil(item.expiresAt) === null || daysUntil(item.expiresAt) >= 0),
    );
    if (!product || (parsedQuantity && convertQuantity(parsedQuantity, product.unit) === null)) {
      return [];
    }
    if (findProfileConflicts({ ingredients: [product.name] }, profile).length) return [];
    return [product];
  });
}

function applyRecipeSubstitutions(recipe, substitutions) {
  const ingredientQuantities = { ...(recipe.ingredientQuantities ?? {}) };
  const ingredients = recipe.ingredients.map((ingredient) => {
    const replacement = substitutions[ingredient];
    if (!replacement) return ingredient;
    if (ingredientQuantities[ingredient] !== undefined) {
      ingredientQuantities[replacement] = ingredientQuantities[ingredient];
      delete ingredientQuantities[ingredient];
    }
    return replacement;
  });
  const steps = (recipe.steps ?? []).map((step) =>
    Object.entries(substitutions).reduce((text, [ingredient, replacement]) => {
      const escaped = ingredient.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return text.replace(new RegExp(escaped, "gi"), replacement);
    }, step),
  );
  return { ...recipe, ingredients, ingredientQuantities, steps };
}

function recipeShoppingQuantity(recipe, ingredient) {
  const raw = recipe.ingredientQuantities?.[ingredient] || "";
  const parsed = raw ? parseQuantity(raw) : null;
  if (!parsed) return { quantity: 1, unit: "un" };
  const unit = raw.match(/^\s*\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?\s*(.*?)\s*$/)?.[1];
  return { quantity: parsed.amount, unit: unit?.trim() || "un" };
}

function recipeShoppingKey(name, unit) {
  return `${normalizeIngredientName(name)}\u0000${unit}`;
}

function RecipeSubstitutionPicker({ ingredient, options, onCancel, onChoose }) {
  if (!ingredient) return null;
  return (
    <div
      className="recipe-substitution-backdrop"
      data-testid="recipe-substitution-picker"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className="recipe-substitution-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-substitution-title"
        aria-describedby="recipe-substitution-note"
      >
        <header>
          <div>
            <h2 id="recipe-substitution-title">Alternativas para {ingredient}</h2>
            <p id="recipe-substitution-note">
              Sugestões disponíveis na despensa. Confirma que são adequadas à receita.
            </p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onCancel} autoFocus>
            <X size={20} />
          </button>
        </header>
        <div className="recipe-substitution-options">
          {options.map((product) => (
            <button
              type="button"
              key={product.id}
              data-testid={`substitution-option-${product.name}`}
              onClick={() => onChoose(product)}
            >
              <strong>{product.name}</strong>
              <small>Na despensa: {product.quantity} {product.unit}</small>
            </button>
          ))}
          {options.length === 0 && (
            <p>Não há alternativas conhecidas disponíveis na despensa.</p>
          )}
        </div>
        <button type="button" className="outline" onClick={onCancel}>
          Cancelar
        </button>
      </section>
    </div>
  );
}

function RecipeShoppingPicker({
  recipe,
  entries,
  pantryOptions,
  pantryProductSelection,
  newIngredient,
  error,
  aiLoading,
  canGenerate,
  onEntryChange,
  onPantryProductChange,
  onNewIngredientChange,
  onAddPantryIngredient,
  onAddNewIngredient,
  onCancel,
  onConfirm,
  onGenerate,
}) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!recipe) return undefined;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    cancelRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        onCancelRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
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
  }, [Boolean(recipe)]);

  if (!recipe) return null;
  const selectedShoppingCount = entries.filter(
    (entry) => entry.selected && !entry.fromPantry,
  ).length;

  return (
    <div
      className="recipe-shopping-backdrop"
      data-testid="recipe-shopping-picker"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <section
        className="recipe-shopping-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-shopping-title"
        ref={dialogRef}
      >
        <header className="recipe-shopping-heading">
          <div>
            <h2 id="recipe-shopping-title">Ingredientes para {recipe.name}</h2>
            <p>Seleciona um ou vários ingredientes e ajusta as quantidades.</p>
          </div>
          <button type="button" aria-label="Fechar" onClick={onCancel}>
            <X size={20} />
          </button>
        </header>
        <div className="recipe-shopping-entries">
          {entries.map((entry, index) => (
            <div className="recipe-shopping-entry" key={`${entry.ingredient}-${index}`}>
              <label>
                <input
                  type="checkbox"
                  data-testid={`recipe-shopping-select-${entry.ingredient}`}
                  checked={entry.selected}
                  onChange={(event) =>
                    onEntryChange(index, { selected: event.target.checked })
                  }
                />
                <span>{entry.ingredient}</span>
              </label>
              {entry.fromPantry && (
                <small className="recipe-shopping-pantry-status">
                  Na despensa: {entry.stockQuantity} {entry.stockUnit}. Usado apenas na sugestão GenAI.
                </small>
              )}
              {entry.isCustom && !entry.fromPantry && (
                <small className="recipe-shopping-new-status">Ingrediente adicionado</small>
              )}
              <div className="recipe-shopping-quantity">
                <input
                  type="number"
                  min="0.001"
                  step="any"
                  aria-label={`Quantidade de ${entry.ingredient}`}
                  data-testid={`recipe-shopping-quantity-${entry.ingredient}`}
                  value={entry.quantity}
                  disabled={!entry.selected || entry.fromPantry}
                  onChange={(event) =>
                    onEntryChange(index, {
                      quantity: event.target.value,
                      preserveExisting: false,
                    })
                  }
                />
                <input
                  type="text"
                  aria-label={`Unidade de ${entry.ingredient}`}
                  data-testid={`recipe-shopping-unit-${entry.ingredient}`}
                  value={entry.unit}
                  disabled={!entry.selected || entry.fromPantry}
                  onChange={(event) =>
                    onEntryChange(index, {
                      unit: event.target.value,
                      preserveExisting: false,
                    })
                  }
                />
              </div>
              {entry.alreadyListed && !entry.fromPantry && (
                <small className="recipe-shopping-existing">
                  Já está na lista. A quantidade desta receita será acrescentada;
                  desmarcar mantém o item existente.
                </small>
              )}
            </div>
          ))}
        </div>
        <section className="recipe-shopping-additions" aria-label="Adicionar ingredientes">
          <h3>Adicionar ingredientes</h3>
          <div className="recipe-shopping-add-row">
            <select
              aria-label="Produto da despensa para adicionar à sugestão"
              data-testid="recipe-shopping-pantry-product"
              value={pantryProductSelection}
              onChange={(event) => onPantryProductChange(event.target.value)}
            >
              <option value="">
                {pantryOptions.length
                  ? "Escolher produto da despensa"
                  : "Sem outros produtos disponíveis"}
              </option>
              {pantryOptions.map((product) => (
                <option
                  key={product.id || `${product.name}-${product.unit}`}
                  value={String(product.id ?? product.name)}
                >
                  {product.name} · {product.quantity} {product.unit}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="outline"
              data-testid="recipe-shopping-add-pantry-product"
              disabled={!pantryProductSelection}
              onClick={onAddPantryIngredient}
            >
              Adicionar da despensa
            </button>
          </div>
          <p>Produtos da despensa só entram na sugestão GenAI, não na lista de compras.</p>
          <div className="recipe-shopping-add-row recipe-shopping-add-new">
            <input
              type="text"
              aria-label="Nome do novo ingrediente"
              data-testid="recipe-shopping-new-name"
              placeholder="Novo ingrediente"
              value={newIngredient.name}
              onChange={(event) => onNewIngredientChange({ name: event.target.value })}
            />
            <input
              type="number"
              min="0.001"
              step="any"
              aria-label="Quantidade do novo ingrediente"
              data-testid="recipe-shopping-new-quantity"
              value={newIngredient.quantity}
              onChange={(event) =>
                onNewIngredientChange({ quantity: event.target.value })
              }
            />
            <input
              type="text"
              aria-label="Unidade do novo ingrediente"
              data-testid="recipe-shopping-new-unit"
              placeholder="unidade"
              value={newIngredient.unit}
              onChange={(event) => onNewIngredientChange({ unit: event.target.value })}
            />
            <button
              type="button"
              className="outline"
              data-testid="recipe-shopping-add-new-product"
              onClick={onAddNewIngredient}
            >
              Adicionar novo
            </button>
          </div>
        </section>
        {error && <small className="recipe-shopping-error" role="alert">{error}</small>}
        <button
          type="button"
          className="outline recipe-shopping-ai"
          data-testid="recipe-shopping-generate-ai"
          disabled={!canGenerate || aiLoading}
          onClick={onGenerate}
        >
          {aiLoading ? "A gerar sugestão..." : "Sugerir receita com a GenAI"}
        </button>
        <footer className="recipe-shopping-actions">
          <button
            type="button"
            className="outline"
            onClick={onCancel}
            ref={cancelRef}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="primary"
            data-testid="recipe-shopping-save"
            onClick={onConfirm}
          >
            Guardar compras ({selectedShoppingCount})
          </button>
        </footer>
      </section>
    </div>
  );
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
  const { items, syncRecipeItems } = useShoppingList();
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
  const [recipeSubstitutions, setRecipeSubstitutions] = useState({});
  const [substitutionIngredient, setSubstitutionIngredient] = useState(null);
  const [shoppingPickerRecipe, setShoppingPickerRecipe] = useState(null);
  const [shoppingDraft, setShoppingDraft] = useState([]);
  const [shoppingPickerError, setShoppingPickerError] = useState("");
  const [pantryProductSelection, setPantryProductSelection] = useState("");
  const [newShoppingIngredient, setNewShoppingIngredient] = useState({
    name: "",
    quantity: "1",
    unit: "un",
  });
  const recipeTriggerRef = useRef(null);
  const recipeModalRef = useRef(null);
  const substitutionTriggerRef = useRef(null);
  const [cookingRecipe, setCookingRecipe] = useState(null); // receita aberta no Cook Mode
  const [selectedAiIngredients, setSelectedAiIngredients] = useState([]);
  const [aiRecipe, setAiRecipe] = useState(null);
  const [aiPlannedIngredients, setAiPlannedIngredients] = useState([]);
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
    const timer = setTimeout(() => setSaveNotification(""), 5000);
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
    setAiPlannedIngredients([]);
    setAiError("");
    setPreviousAiRecipes([]);
  }, [activeProfile?.id]);
  const selectedRecipe =
    visible.find((recipe) => recipe.id === selectedRecipeId) ||
    (selectedRecipeId === aiRecipeWithOverlap?.id
      ? aiRecipeWithOverlap
      : null);

  useEffect(() => {
    if (!selectedRecipe) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    recipeModalRef.current?.querySelector("button")?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        if (document.querySelector('[data-testid="recipe-shopping-picker"]')) {
          closeShoppingEditor();
        } else if (document.querySelector('[data-testid="recipe-substitution-picker"]')) {
          closeSubstitutionPicker();
        } else if (document.querySelector('[data-testid="save-recipe-picker"]')) {
          closeSavePicker();
        } else {
          closeRecipeDetails();
        }
        return;
      }
      if (event.key !== "Tab") return;
      const activeDialog =
        document.querySelector('[data-testid="recipe-shopping-picker"] [role="dialog"]') ||
        document.querySelector('[data-testid="recipe-substitution-picker"] [role="dialog"]') ||
        document.querySelector('[data-testid="save-recipe-picker"] [role="dialog"]') ||
        recipeModalRef.current;
      const focusable = activeDialog?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!activeDialog.contains(document.activeElement)) {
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
      recipeTriggerRef.current?.focus();
    };
  }, [selectedRecipeId, Boolean(selectedRecipe)]);

  function openRecipeDetails(recipeId, event) {
    recipeTriggerRef.current = event.currentTarget;
    setRecipeSubstitutions({});
    setSubstitutionIngredient(null);
    setSelectedRecipeId(recipeId);
  }

  function closeRecipeDetails() {
    setSelectedRecipeId(null);
    setRecipeSubstitutions({});
    setSubstitutionIngredient(null);
  }

  function openSubstitutionPicker(ingredient, event) {
    substitutionTriggerRef.current = event.currentTarget;
    setSubstitutionIngredient(ingredient);
  }

  function closeSubstitutionPicker() {
    setSubstitutionIngredient(null);
    substitutionTriggerRef.current?.focus();
  }

  function chooseSubstitute(ingredient, product) {
    setRecipeSubstitutions((current) => ({
      ...current,
      [ingredient]: product.name,
    }));
    closeSubstitutionPicker();
  }

  function openShoppingEditor(recipe) {
    const overlap = recipe.overlap ?? ingredientOverlap(recipe, products);
    const recipeIngredients = recipe.ingredients.map((ingredient) => {
      const normalizedName = normalizeIngredientName(ingredient);
      const linkedItem = items.find(
        (item) =>
          normalizeIngredientName(item.name) === normalizedName &&
          Object.prototype.hasOwnProperty.call(item.recipeQuantities ?? {}, recipe.id),
      );
      const existingItem = items.find(
        (item) => normalizeIngredientName(item.name) === normalizedName,
      );
      const recipeAmount = recipeShoppingQuantity(recipe, ingredient);
      const linkedQuantity = linkedItem?.recipeQuantities?.[recipe.id];
      const pantryProduct = products.find(
        (product) =>
          Number(product.quantity) > 0 &&
          ingredientMatches(ingredient, product.name) &&
          (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0),
      );
      return {
        ingredient,
        selected:
          overlap.missing.includes(ingredient) ||
          Boolean(linkedItem) ||
          Boolean(existingItem),
        quantity: pantryProduct
          ? pantryProduct.quantity
          : linkedQuantity > 0
            ? linkedQuantity
            : recipeAmount.quantity,
        unit: pantryProduct
          ? pantryProduct.unit
          : linkedQuantity > 0
            ? linkedItem.unit
            : recipeAmount.unit,
        preserveExisting: false,
        alreadyListed: Boolean(existingItem),
        fromPantry: Boolean(pantryProduct),
        stockQuantity: pantryProduct?.quantity,
        stockUnit: pantryProduct?.unit,
      };
    });
    const recipeIngredientNames = new Set(
      recipe.ingredients.map(normalizeIngredientName),
    );
    const additionalLinkedItems = items
      .filter(
        (item) =>
          Number(item.recipeQuantities?.[recipe.id]) > 0 &&
          !recipeIngredientNames.has(normalizeIngredientName(item.name)),
      )
      .map((item) => {
        const pantryProduct = products.find(
          (product) =>
            Number(product.quantity) > 0 &&
            ingredientMatches(item.name, product.name) &&
            (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0),
        );
        return {
          ingredient: item.name,
          selected: true,
          quantity: pantryProduct?.quantity ?? item.recipeQuantities[recipe.id],
          unit: pantryProduct?.unit ?? item.unit,
          preserveExisting: false,
          alreadyListed: true,
          isCustom: true,
          fromPantry: Boolean(pantryProduct),
          stockQuantity: pantryProduct?.quantity,
          stockUnit: pantryProduct?.unit,
        };
      });
    setShoppingPickerRecipe(recipe);
    setShoppingDraft([...recipeIngredients, ...additionalLinkedItems]);
    setShoppingPickerError("");
    setAiError("");
    setPantryProductSelection("");
    setNewShoppingIngredient({ name: "", quantity: "1", unit: "un" });
  }

  function shoppingActionLabel(recipe) {
    const missing = (recipe.overlap ?? ingredientOverlap(recipe, products)).missing;
    if (!missing.length) return "";
    const alreadyListed = missing.filter((ingredient) =>
      items.some(
        (item) =>
          normalizeIngredientName(item.name) === normalizeIngredientName(ingredient),
      ),
    ).length;
    if (alreadyListed === missing.length) return "Ingredientes já adicionados · Editar";
    if (alreadyListed) return "Editar ingredientes em falta";
    return "Adicionar ingredientes em falta";
  }

  function closeShoppingEditor() {
    setShoppingPickerRecipe(null);
    setShoppingPickerError("");
    setPantryProductSelection("");
  }

  function updateShoppingEntry(index, patch) {
    setShoppingDraft((current) =>
      current.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, ...patch } : entry,
      ),
    );
    setShoppingPickerError("");
  }

  function addPantryIngredient() {
    const product = products.find(
      (item) => String(item.id ?? item.name) === pantryProductSelection,
    );
    if (!product) return;
    const existingIndex = shoppingDraft.findIndex(
      (entry) =>
        normalizeIngredientName(entry.ingredient) ===
        normalizeIngredientName(product.name),
    );
    if (existingIndex >= 0) {
      updateShoppingEntry(existingIndex, {
        selected: true,
        quantity: product.quantity,
        unit: product.unit,
        fromPantry: true,
        stockQuantity: product.quantity,
        stockUnit: product.unit,
      });
    } else {
      setShoppingDraft((current) => [
        ...current,
        {
          ingredient: product.name,
          selected: true,
          quantity: product.quantity,
          unit: product.unit,
          preserveExisting: false,
          alreadyListed: false,
          isCustom: true,
          fromPantry: true,
          stockQuantity: product.quantity,
          stockUnit: product.unit,
        },
      ]);
    }
    setPantryProductSelection("");
    setShoppingPickerError("");
  }

  function addNewShoppingIngredient() {
    const name = newShoppingIngredient.name.trim();
    const quantity = Number(newShoppingIngredient.quantity);
    const unit = newShoppingIngredient.unit.trim();
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || !unit) {
      setShoppingPickerError("Indica o nome, uma quantidade válida e a unidade do ingrediente.");
      return;
    }
    const existingIndex = shoppingDraft.findIndex(
      (entry) =>
        normalizeIngredientName(entry.ingredient) === normalizeIngredientName(name),
    );
    if (existingIndex >= 0) {
      updateShoppingEntry(existingIndex, { selected: true });
      setShoppingPickerError("Esse ingrediente já está na seleção.");
      return;
    }
    const pantryProduct = products.find(
      (product) =>
        Number(product.quantity) > 0 &&
        ingredientMatches(name, product.name) &&
        (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0),
    );
    setShoppingDraft((current) => [
      ...current,
      {
        ingredient: name,
        selected: true,
        quantity: pantryProduct?.quantity ?? quantity,
        unit: pantryProduct?.unit ?? unit,
        preserveExisting: false,
        alreadyListed: items.some(
          (item) =>
            normalizeIngredientName(item.name) === normalizeIngredientName(name),
        ),
        isCustom: true,
        fromPantry: Boolean(pantryProduct),
        stockQuantity: pantryProduct?.quantity,
        stockUnit: pantryProduct?.unit,
      },
    ]);
    setNewShoppingIngredient({ name: "", quantity: "1", unit: "un" });
    setShoppingPickerError("");
  }

  function saveShoppingSelection() {
    if (!shoppingPickerRecipe) return;
    const selectedDraft = shoppingDraft.filter((entry) => entry.selected);
    const pantryOnly = selectedDraft.filter((entry) => entry.fromPantry);
    const selected = selectedDraft
      .filter((entry) => !entry.fromPantry)
      .map((entry) => ({
        name: entry.ingredient,
        quantity: Number(entry.quantity),
        unit: entry.unit.trim(),
        checked: false,
        preserveExisting: entry.preserveExisting,
      }));
    if (
      selected.some(
        (entry) =>
          !entry.name.trim() ||
          !Number.isFinite(entry.quantity) ||
          entry.quantity <= 0 ||
          !entry.unit,
      )
    ) {
      setShoppingPickerError("Verifica os nomes, quantidades e unidades selecionados.");
      return;
    }

    const recipeId = shoppingPickerRecipe.id;
    const linkedBefore = items.filter(
      (item) => Number(item.recipeQuantities?.[recipeId]) > 0,
    );
    const selectedKeys = new Set(
      selected.map((entry) => recipeShoppingKey(entry.name, entry.unit)),
    );
    const removedFromRecipe = linkedBefore
      .filter((item) => !selectedKeys.has(recipeShoppingKey(item.name, item.unit)))
      .map((item) => item.name);
    const currentKeys = new Set(items.map((item) => recipeShoppingKey(item.name, item.unit)));
    const newlySelected = selected
      .filter((entry) => !currentKeys.has(recipeShoppingKey(entry.name, entry.unit)))
      .map((entry) => entry.name);
    const updatedExisting = selected
      .filter((entry) => currentKeys.has(recipeShoppingKey(entry.name, entry.unit)))
      .filter((entry) => !linkedBefore.some(
        (item) => recipeShoppingKey(item.name, item.unit) === recipeShoppingKey(entry.name, entry.unit),
      ))
      .map((entry) => entry.name);
    const result = syncRecipeItems(recipeId, selected);
    if (!result.ok) {
      setShoppingPickerError("Não foi possível guardar a seleção. Verifica as quantidades.");
      return;
    }

    if (newlySelected.length) {
      setSaveNotification(
        `Adicionados à lista de compras: ${newlySelected.join(", ")}.${
          pantryOnly.length
            ? ` ${pantryOnly.map((entry) => entry.ingredient).join(", ")} ficou só na sugestão GenAI.`
            : ""
        }`,
      );
    } else if (removedFromRecipe.length) {
      setSaveNotification(
        `Removidos da seleção desta receita: ${removedFromRecipe.join(", ")}. Itens preexistentes ou partilhados foram mantidos.`,
      );
    } else if (updatedExisting.length) {
      setSaveNotification(
        `Quantidades da receita atualizadas: ${updatedExisting.join(", ")}. As quantidades anteriores foram preservadas.`,
      );
    } else {
      setSaveNotification(
        pantryOnly.length
          ? `${pantryOnly.map((entry) => entry.ingredient).join(", ")} ficou só na sugestão GenAI; não foi adicionado à lista de compras.`
          : "Seleção atualizada. Os ingredientes já existentes na lista foram mantidos.",
      );
    }
    closeShoppingEditor();
  }

  function toggleAiIngredient(name) {
    setPreviousAiRecipes([]); // outros ingredientes: começa de novo
    setSelectedAiIngredients((selected) =>
      selected.includes(name)
        ? selected.filter((item) => item !== name)
        : [...selected, name],
    );
  }

  /** Gera uma receita. Com `another`, pede uma diferente das já mostradas e substitui a atual. */
  async function generateAiRecipe({
    another = false,
    retry = false,
    ingredientNames = selectedAiIngredients,
    additionalIngredients = another || retry ? aiPlannedIngredients : [],
    openResult = false,
  } = {}) {
    if (
      !activeProfile ||
      (!ingredientNames.length && !additionalIngredients.length) ||
      aiLoading
    ) return;
    if (!openResult && !another && !retry) setAiPlannedIngredients([]);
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
      const selectedNames = new Set(ingredientNames.map(normalizeIngredientName));
      const selectedProducts = products
        .filter((product) =>
          selectedNames.has(normalizeIngredientName(product.name)),
        )
        .map((product) => ({
          name: product.name,
          quantity: product.quantity,
          unit: product.unit,
          priority: isExpiringSoon(product),
        }));
      const selectedProductNames = new Set(
        selectedProducts.map((product) => normalizeIngredientName(product.name)),
      );
      additionalIngredients.forEach((ingredient) => {
        const key = normalizeIngredientName(ingredient.name);
        if (selectedProductNames.has(key)) return;
        selectedProducts.push({
          name: ingredient.name,
          quantity: Number(ingredient.quantity),
          unit: ingredient.unit,
          priority: false,
        });
        selectedProductNames.add(key);
      });
      const requestIngredients = selectedProducts.map((product) => product.name);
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
        selectedIngredients: requestIngredients,
        previousRecipes,
      });
      setAiRecipe(recipe);
      setSelectedAiIngredients(requestIngredients);
      if (openResult) {
        setAiPlannedIngredients(additionalIngredients);
        setRecipeSubstitutions({});
        setSelectedRecipeId(recipe.id);
        closeShoppingEditor();
      }
    } catch (error) {
      console.error("SmartPantry: Sous-Chef request failed", error);
      setAiError(error.message || "O Sous-Chef está temporariamente indisponível. Tenta mais tarde.");
    } finally {
      setAiLoading(false);
    }
  }
  function generateRecipeFromShoppingSelection() {
    if (!shoppingPickerRecipe) return;
    const selected = shoppingDraft.filter((entry) => entry.selected);
    const pantryProducts = selected.flatMap((entry) =>
      products.filter(
        (product) =>
          Number(product.quantity) > 0 &&
          ingredientMatches(entry.ingredient, product.name) &&
          (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0),
      ),
    );
    const pantryNamesForRequest = [
      ...new Set(pantryProducts.map((product) => product.name)),
    ];
    const plannedIngredients = selected.filter(
      (entry) =>
        !products.some(
          (product) =>
            Number(product.quantity) > 0 &&
            ingredientMatches(entry.ingredient, product.name) &&
            (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0),
        ),
    );
    generateAiRecipe({
      ingredientNames: pantryNamesForRequest,
      additionalIngredients: plannedIngredients.map((entry) => ({
        name: entry.ingredient,
        quantity: Number(entry.quantity),
        unit: entry.unit,
      })),
      openResult: true,
    });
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

  if (cookingRecipe) {
    return <CookMode
        recipe={cookingRecipe}
        onExit={() => setCookingRecipe(null)}
        onHome={() => go("dashboard")}
      />;
  }

  let selectedRecipeModal = null;
  if (selectedRecipe) {
    const isSaved = isRecipeSaved(selectedRecipe);
    const cookingVersion = applyRecipeSubstitutions(selectedRecipe, recipeSubstitutions);
    const detailOverlap = ingredientOverlap(cookingVersion, products);
    const detailCookBlocker = cookModeBlocker(
      cookingVersion,
      detailOverlap,
    );
    const detailSource =
      selectedRecipe.source === "AI" ? "AI" : "Catalog";
    const missingIngredients = detailOverlap.missing;
    const substitutionOptions = substitutionIngredient
      ? findPantrySubstitutes(substitutionIngredient, selectedRecipe, products, activeProfile)
          .filter(
            (product) =>
              normalizeIngredientName(product.name) !==
              normalizeIngredientName(recipeSubstitutions[substitutionIngredient]),
          )
      : [];
    selectedRecipeModal = (
      <div
        className="recipe-detail-backdrop"
        data-testid="recipe-detail-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeRecipeDetails();
        }}
      >
        <section
          className="recipe-detail-modal"
          data-testid={`recipe-detail-${selectedRecipe.name}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="recipe-detail-title"
          ref={recipeModalRef}
        >
          <header className="recipe-modal-header">
            <div className="recipe-detail-heading">
              <strong id="recipe-detail-title">{selectedRecipe.name}</strong>
              <small>Detalhes da receita</small>
            </div>
            <button
              type="button"
              className="recipe-modal-close"
              aria-label="Fechar detalhes da receita"
              data-testid="recipe-detail-close"
              onClick={closeRecipeDetails}
            >
              <X size={20} />
            </button>
          </header>
          <div className="recipe-modal-content">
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
                {detailOverlap.percentage}%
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
            {cookingVersion.ingredientQuantities && (
              <div
                className="recipe-quantities"
                data-testid={`recipe-quantities-${selectedRecipe.name}`}
              >
                {cookingVersion.ingredients.map((ingredient) => (
                  <span key={ingredient}>
                    {ingredient}: {cookingVersion.ingredientQuantities[ingredient]}
                  </span>
                ))}
              </div>
            )}
            <div className="recipe-ingredients" data-testid="recipe-ingredients">
              <h2>Ingredientes</h2>
              {selectedRecipe.ingredients.map((originalIngredient) => {
                const replacement = recipeSubstitutions[originalIngredient];
                const ingredient = replacement || originalIngredient;
                const product = findPantryProduct(ingredient, products);
                const available = Boolean(product);
                const expiryStatus = available ? productExpiryLabel(product) : null;
                const expired = available && daysUntil(product.expiresAt) !== null &&
                  daysUntil(product.expiresAt) < 0;
                const alternatives = findPantrySubstitutes(
                  originalIngredient,
                  selectedRecipe,
                  products,
                  activeProfile,
                ).filter(
                  (option) =>
                    normalizeIngredientName(option.name) !==
                    normalizeIngredientName(replacement),
                );
                return (
                  <div
                    className={`recipe-ingredient ${available ? "in-stock" : "missing"} ${expired ? "expired" : ""}`}
                    data-testid={`${available ? "in-stock" : "missing"}-${originalIngredient}`}
                    key={originalIngredient}
                  >
                    <span>
                      {replacement ? `${originalIngredient} → ${replacement}` : originalIngredient}
                    </span>
                    <div className="recipe-ingredient-info">
                      <small>
                        {available ? (
                          <span className="recipe-product-status">
                            <b>{product.quantity} {product.unit}</b>
                            <em>{expiryStatus}</em>
                          </span>
                        ) : "Sem stock"}
                      </small>
                      {alternatives.length > 0 && (
                        <button
                          type="button"
                          className="recipe-substitute-trigger"
                          data-testid={`recipe-substitute-${originalIngredient}`}
                          onClick={(event) => openSubstitutionPicker(originalIngredient, event)}
                        >
                          {replacement ? "Alterar alternativa" : "Substituir"}
                        </button>
                      )}
                      {replacement && (
                        <button
                          type="button"
                          className="recipe-substitute-trigger"
                          data-testid={`recipe-substitution-reset-${originalIngredient}`}
                          onClick={() => {
                            setRecipeSubstitutions((current) => {
                              const next = { ...current };
                              delete next[originalIngredient];
                              return next;
                            });
                          }}
                        >
                          Repor original
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {cookingVersion.steps?.length > 0 && (
              <div
                className="recipe-steps"
                data-testid={`recipe-steps-${selectedRecipe.name}`}
              >
                <h2>Preparação</h2>
                <ol>
                  {cookingVersion.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          <footer className="recipe-modal-actions">
            <button
              type="button"
              className="primary cook-start"
              data-testid={`cook-mode-start-${selectedRecipe.name}`}
              disabled={Boolean(detailCookBlocker)}
              onClick={() => !detailCookBlocker && setCookingRecipe(cookingVersion)}
            >
              <Play size={18} /> Começar a cozinhar
            </button>
            <button
              type="button"
              className="outline"
              data-testid={`bookmark-${selectedRecipe.name}`}
              aria-label={`Guardar ou remover ${selectedRecipe.name} no livro`}
              aria-pressed={isSaved}
              disabled={Boolean(selectedRecipe.conflicts?.length)}
              onClick={() => toggleRecipeSaved({ ...selectedRecipe, source: detailSource })}
            >
              {isSaved ? "Guardado no livro" : "Guardar no livro"}
            </button>
            {missingIngredients.length > 0 && (
              <button
                type="button"
                className="outline recipe-modal-shopping"
                data-testid={`recipe-add-missing-${selectedRecipe.name}`}
                onClick={() => openShoppingEditor({ ...cookingVersion, overlap: detailOverlap })}
              >
                <ShoppingCart size={18} />
                {shoppingActionLabel({ ...cookingVersion, overlap: detailOverlap })}
              </button>
            )}
            {detailCookBlocker && (
              <small className="cook-unavailable" data-testid={`cook-mode-blocked-${selectedRecipe.name}`}>
                {detailCookBlocker}
              </small>
            )}
          </footer>
          <RecipeSubstitutionPicker
            ingredient={substitutionIngredient}
            options={substitutionOptions}
            onCancel={closeSubstitutionPicker}
            onChoose={(product) => chooseSubstitute(substitutionIngredient, product)}
          />
        </section>
      </div>
    );
  }

  const shoppingPantryOptions = products.filter(
    (product) =>
      Number(product.quantity) > 0 &&
      (daysUntil(product.expiresAt) === null || daysUntil(product.expiresAt) >= 0) &&
      !shoppingDraft.some((entry) => ingredientMatches(entry.ingredient, product.name)),
  );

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
              onClick={(event) => openRecipeDetails(aiRecipe.id, event)}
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
                onClick={() => openShoppingEditor(aiRecipeWithOverlap)}
              >
                {shoppingActionLabel(aiRecipeWithOverlap)}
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
                onClick={(event) => openRecipeDetails(recipe.id, event)}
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
                  onClick={() => openShoppingEditor(recipe)}
                >
                  {shoppingActionLabel(recipe)}
                </button>
              )}
              {recipe.steps?.length > 0 && (
                <button
                  type="button"
                  className="outline cook-card-action"
                  data-testid={`cook-mode-card-${recipe.name}`}
                  disabled={recipe.overlap.missing.length > 0}
                  title={cookModeBlocker(recipe, recipe.overlap) || undefined}
                  onClick={() => recipe.overlap.missing.length === 0 && setCookingRecipe(recipe)}
                >
                  <Play size={16} />
                  {recipe.overlap.missing.length > 0
                    ? `Cook Mode: falta${recipe.overlap.missing.length === 1 ? "" : "m"} ${recipe.overlap.missing.length} ${recipe.overlap.missing.length === 1 ? "ingrediente" : "ingredientes"}`
                    : "Cozinhar (Cook Mode)"}
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <BottomNav current="recipes" onNavigate={navigate} />
      {selectedRecipeModal}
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
      <RecipeShoppingPicker
        recipe={shoppingPickerRecipe}
        entries={shoppingDraft}
        pantryOptions={shoppingPantryOptions}
        pantryProductSelection={pantryProductSelection}
        newIngredient={newShoppingIngredient}
        error={shoppingPickerError || aiError}
        aiLoading={aiLoading}
        canGenerate={
          Boolean(activeProfile) &&
          shoppingDraft.some((entry) => entry.selected) &&
          shoppingDraft
            .filter((entry) => entry.selected)
            .every(
              (entry) =>
                Number.isFinite(Number(entry.quantity)) &&
                Number(entry.quantity) > 0 &&
                Boolean(entry.unit.trim()),
            )
        }
        onEntryChange={updateShoppingEntry}
        onPantryProductChange={setPantryProductSelection}
        onNewIngredientChange={(patch) =>
          setNewShoppingIngredient((current) => ({ ...current, ...patch }))
        }
        onAddPantryIngredient={addPantryIngredient}
        onAddNewIngredient={addNewShoppingIngredient}
        onCancel={closeShoppingEditor}
        onConfirm={saveShoppingSelection}
        onGenerate={generateRecipeFromShoppingSelection}
      />
    </section>
  );
}
