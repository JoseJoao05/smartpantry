import React, { useState } from "react";
import { X, UserRound, Trash2 } from "lucide-react";
import { Logo } from "../components/UI";
import { STORAGE_KEY } from "../services/profileStorage";
import {
  PANTRY_INITIALIZED_KEY,
  PANTRY_STORAGE_KEY,
} from "../services/pantryStorage";
import { RECIPE_BOOK_KEY } from "../services/recipeBookStorage";
import { SHOPPING_LIST_STORAGE_KEY } from "../services/shoppingListStorage";

export function Settings({ go }) {
  const [resetError, setResetError] = useState("");

  function resetData() {
    const confirmed = window.confirm(
      "Queres mesmo repor os dados da app? Os perfis, a despensa, a lista de compras e as receitas guardadas serão apagados.",
    );
    if (!confirmed) return;

    try {
      [
        STORAGE_KEY,
        PANTRY_STORAGE_KEY,
        PANTRY_INITIALIZED_KEY,
        SHOPPING_LIST_STORAGE_KEY,
        RECIPE_BOOK_KEY,
      ].forEach((key) => window.localStorage.removeItem(key));
      window.sessionStorage.removeItem("smartpantry:demo-session");
      window.location.reload();
    } catch (error) {
      console.error("SmartPantry: não foi possível repor os dados", error);
      setResetError(
        "Não foi possível repor os dados. Verifica as permissões de armazenamento e tenta novamente.",
      );
    }
  }

  const rows = [
    [UserRound, "Perfil e preferências", () => go("profiles")],
    [Trash2, "Repor dados", resetData],
  ];

  return (
    <section className="screen settings">
      <div className="settings-hero">
        <button aria-label="Fechar menu" onClick={() => go("dashboard")}>
          <X size={22} />
        </button>
        <Logo compact />
      </div>
      <div className="settings-panel">
        {rows.map(([Icon, label, fn]) => (
          <button
            key={label}
            onClick={fn}
            data-testid={label === "Repor dados" ? "reset-app-data" : undefined}
          >
            <Icon size={19} />
            <span>{label}</span>
          </button>
        ))}
        {resetError && (
          <p role="alert" data-testid="reset-app-data-error">
            {resetError}
          </p>
        )}
        <small>v1.0.0 · Sprint 1</small>
      </div>
    </section>
  );
}
