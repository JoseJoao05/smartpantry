import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  loadShoppingList,
  newShoppingItemId,
  saveShoppingList,
  validateShoppingItem,
} from "../services/shoppingListStorage";

const Context = createContext(null);

function normalize(values) {
  return {
    name: values.name.trim(),
    quantity: Number(values.quantity),
    unit: values.unit,
    checked: Boolean(values.checked),
  };
}

export function ShoppingListProvider({ children }) {
  const [state, setState] = useState(loadShoppingList);
  useEffect(() => saveShoppingList(state), [state]);

  function addItem(values) {
    const errors = validateShoppingItem(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    const normalized = normalize(values);
    const existing = state.items.find(
      (item) =>
        item.name.toLowerCase() === normalized.name.toLowerCase() &&
        item.unit === normalized.unit,
    );
    const item = existing
      ? { ...existing, quantity: existing.quantity + normalized.quantity }
      : { ...normalized, id: newShoppingItemId() };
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
    const item = { ...normalize(values), id };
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

  const value = useMemo(
    () => ({ items: state.items, addItem, updateItem, removeItem, toggleItem, removeItems }),
    [state],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useShoppingList = () => useContext(Context);
