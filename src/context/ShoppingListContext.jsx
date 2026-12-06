import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  loadShoppingList,
  newShoppingItemId,
  saveShoppingList,
  validateShoppingItem,
} from "../services/shoppingListStorage";
import { normalizeIngredientName } from "../services/recipeService";
import { DATA_IMPORTED_EVENT } from "../services/dataPortability";

const Context = createContext(null);

function normalize(values) {
  return {
    name: values.name.trim(),
    quantity: Number(values.quantity),
    unit: values.unit,
    checked: Boolean(values.checked),
  };
}

function recipeQuantityTotal(recipeQuantities = {}) {
  return Object.values(recipeQuantities).reduce(
    (total, quantity) => total + (Number(quantity) || 0),
    0,
  );
}

function trackedItem(item) {
  const recipeQuantities =
    item.recipeQuantities && typeof item.recipeQuantities === "object"
      ? item.recipeQuantities
      : {};
  const baseQuantity = Number.isFinite(Number(item.baseQuantity))
    ? Number(item.baseQuantity)
    : Math.max(0, item.quantity - recipeQuantityTotal(recipeQuantities));
  return { recipeQuantities, baseQuantity };
}

function itemKey(item) {
  return `${normalizeIngredientName(item.name)}\u0000${item.unit}`;
}

export function ShoppingListProvider({ children }) {
  const [state, setState] = useState(loadShoppingList);
  useEffect(() => saveShoppingList(state), [state]);
  useEffect(() => {
    const reload = () => setState(loadShoppingList());
    window.addEventListener(DATA_IMPORTED_EVENT, reload);
    return () => window.removeEventListener(DATA_IMPORTED_EVENT, reload);
  }, []);

  function addItem(values) {
    const errors = validateShoppingItem(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    const normalized = normalize(values);
    const existing = state.items.find(
      (item) =>
        item.name.toLowerCase() === normalized.name.toLowerCase() &&
        item.unit === normalized.unit,
    );
    const tracking = existing ? trackedItem(existing) : null;
    const baseQuantity = tracking
      ? tracking.baseQuantity + normalized.quantity
      : normalized.quantity;
    const recipeQuantities = tracking?.recipeQuantities ?? {};
    const item = existing
      ? {
          ...existing,
          ...normalized,
          baseQuantity,
          recipeQuantities,
          quantity: baseQuantity + recipeQuantityTotal(recipeQuantities),
        }
      : {
          ...normalized,
          id: newShoppingItemId(),
          baseQuantity,
          recipeQuantities,
        };
    setState((old) => ({
      ...old,
      items: existing
        ? old.items.map((current) => (current.id === existing.id ? item : current))
        : [...old.items, item],
    }));
    return { ok: true, item };
  }

  function updateItem(id, values) {
    const errors = validateShoppingItem(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    const normalized = normalize(values);
    const item = {
      ...normalized,
      id,
      baseQuantity: normalized.quantity,
      recipeQuantities: {},
    };
    setState((old) => ({
      ...old,
      items: old.items.map((current) => (current.id === id ? item : current)),
    }));
    return { ok: true, item };
  }

  function removeItem(id) {
    setState((old) => ({ ...old, items: old.items.filter((item) => item.id !== id) }));
  }

  function toggleItem(id) {
    setState((old) => ({
      ...old,
      items: old.items.map((item) =>
        item.id === id ? { ...item, checked: !item.checked } : item,
      ),
    }));
  }

  function removeItems(ids) {
    const selected = new Set(ids);
    setState((old) => ({ ...old, items: old.items.filter((item) => !selected.has(item.id)) }));
  }

  function syncRecipeItems(recipeId, selectedEntries) {
    const errors = selectedEntries
      .map((item) => validateShoppingItem(item))
      .filter((itemErrors) => Object.keys(itemErrors).length);
    if (errors.length) return { ok: false, errors };

    const desired = new Map(
      selectedEntries.map((item) => [itemKey(item), item]),
    );
    setState((old) => {
      const handled = new Set();
      let items = old.items.flatMap((item) => {
        const { recipeQuantities, baseQuantity } = trackedItem(item);
        if (!(recipeId in recipeQuantities)) return [item];
        const key = itemKey(item);
        const selection = desired.get(key);
        const nextQuantities = { ...recipeQuantities };
        if (selection) {
          nextQuantities[recipeId] =
            selection.preserveExisting && nextQuantities[recipeId] === undefined
              ? 0
              : selection.quantity;
          handled.add(key);
        } else {
          delete nextQuantities[recipeId];
        }
        const quantity = baseQuantity + recipeQuantityTotal(nextQuantities);
        if (quantity <= 0) return [];
        return [
          {
            ...item,
            quantity,
            baseQuantity,
            recipeQuantities: nextQuantities,
          },
        ];
      });

      selectedEntries.forEach((selection) => {
        const key = itemKey(selection);
        if (handled.has(key)) return;
        const existingIndex = items.findIndex((item) => itemKey(item) === key);
        if (existingIndex >= 0) {
          const item = items[existingIndex];
          const tracking = trackedItem(item);
          const recipeQuantities = {
            ...tracking.recipeQuantities,
            [recipeId]: selection.preserveExisting ? 0 : selection.quantity,
          };
          items[existingIndex] = {
            ...item,
            baseQuantity: tracking.baseQuantity,
            recipeQuantities,
            quantity: tracking.baseQuantity + recipeQuantityTotal(recipeQuantities),
          };
          handled.add(key);
          return;
        }
        const recipeQuantities = { [recipeId]: selection.quantity };
        items.push({
          ...normalize(selection),
          id: newShoppingItemId(),
          baseQuantity: 0,
          recipeQuantities,
          quantity: recipeQuantityTotal(recipeQuantities),
        });
        handled.add(key);
      });

      return { ...old, items };
    });
    return { ok: true };
  }

  const value = useMemo(
    () => ({
      items: state.items,
      addItem,
      updateItem,
      removeItem,
      toggleItem,
      removeItems,
      syncRecipeItems,
    }),
    [state],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useShoppingList = () => useContext(Context);
