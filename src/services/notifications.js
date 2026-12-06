import { daysUntil } from "./pantryStorage.js";
import { findPantryProduct } from "./recipeService.js";

function expiryMessage(product, days) {
  if (days < 0) {
    const elapsed = Math.abs(days);
    return `${product.name} expirou há ${elapsed} ${elapsed === 1 ? "dia" : "dias"}.`;
  }
  if (days === 0) return `${product.name} expira hoje.`;
  if (days === 1) return `${product.name} expira amanhã.`;
  return `${product.name} expira em ${days} dias.`;
}

function ingredientName(ingredient) {
  return typeof ingredient === "string" ? ingredient : ingredient?.name;
}

export function getNotifications({ products = [], items = [], recipes = [] } = {}) {
  const notifications = [];

  products.forEach((product) => {
    const days = daysUntil(product.expiresAt);
    if (days !== null && days <= 2) {
      notifications.push({
        id: `expiry-${product.id}`,
        type: "expiry",
        title: days < 0 ? "Produto expirado" : "Produto perto de expirar",
        message: expiryMessage(product, days),
        destination: "pantry",
      });
    }

    const quantity = Number(product.quantity);
    if (Number.isFinite(quantity) && quantity <= 1) {
      notifications.push({
        id: `stock-${product.id}`,
        type: "stock",
        title: "Stock baixo",
        message:
          quantity <= 0
            ? `Está sem ${product.name}.`
            : `Está quase sem ${product.name} (${product.quantity} ${product.unit}).`,
        destination: "pantry",
      });
    }
  });

  items
    .filter((item) => !item.checked)
    .forEach((item) => {
      notifications.push({
        id: `shopping-${item.id}`,
        type: "shopping",
        title: "Por comprar",
        message: `Não te esqueças de comprar ${item.name} (${item.quantity} ${item.unit}).`,
        destination: "shopping",
      });
    });

  const expiringProducts = products.filter((product) => {
    const days = daysUntil(product.expiresAt);
    return days !== null && days >= 0 && days <= 2;
  });

  recipes.forEach((recipe) => {
    const ingredients = Array.isArray(recipe.ingredients)
      ? recipe.ingredients.map(ingredientName).filter(Boolean)
      : [];
    const productsToUse = ingredients
      .map((ingredient) => findPantryProduct(ingredient, expiringProducts))
      .filter(
        (product, index, matches) =>
          product && matches.findIndex((match) => match?.id === product.id) === index,
      );
    if (productsToUse.length === 0) return;

    notifications.push({
      id: `recipe-${recipe.id || recipe.name}`,
      type: "recipe",
      title: "Sugestão para aproveitar alimentos",
      message: `Podes preparar ${recipe.name} com ${productsToUse
        .map((product) => product.name)
        .join(", ")} antes de expirarem.`,
      destination: "recipes",
    });
  });

  return notifications;
}
