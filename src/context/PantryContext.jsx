import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  loadPantry,
  savePantry,
  validateProduct,
  validateCategory,
  newProductId,
  DEFAULT_CATEGORIES,
} from "../services/pantryStorage";
import { DATA_IMPORTED_EVENT } from "../services/dataPortability";

const Context = createContext(null);

function normalize(values) {
  return {
    name: values.name.trim(),
    category: values.category,
    quantity: Number(values.quantity),
    unit: values.unit,
    expiresAt: values.expiresAt || null,
  };
}

export function PantryProvider({ children }) {
  const [state, setState] = useState(loadPantry);
  useEffect(() => savePantry(state), [state]);
  useEffect(() => {
    const reload = () => setState(loadPantry());
    window.addEventListener(DATA_IMPORTED_EVENT, reload);
    return () => window.removeEventListener(DATA_IMPORTED_EVENT, reload);
  }, []);

  const categories = [...DEFAULT_CATEGORIES, ...state.categories];

  function addProduct(values) {
    const errors = validateProduct(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    const product = { ...normalize(values), id: newProductId() };
    setState((old) => ({ ...old, products: [...old.products, product] }));
    return { ok: true, product };
  }

  function updateProduct(id, values) {
    const errors = validateProduct(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    setState((old) => ({
      ...old,
      products: old.products.map((p) =>
        p.id === id ? { ...p, ...normalize(values), id } : p,
      ),
    }));
    return { ok: true };
  }

  function deleteProduct(id) {
    setState((old) => ({
      ...old,
      products: old.products.filter((p) => p.id !== id),
    }));
  }

  function addCategory(name) {
    const error = validateCategory(name, categories);
    if (error) return { ok: false, error };
    const value = name.trim();
    setState((old) => ({ ...old, categories: [...old.categories, value] }));
    return { ok: true, category: value };
  }

  const value = useMemo(
    () => ({
      products: state.products,
      categories,
      addProduct,
      updateProduct,
      deleteProduct,
      addCategory,
    }),
    [state],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const usePantry = () => useContext(Context);
