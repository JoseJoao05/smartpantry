import React, { useRef, useState } from "react";
import { X, UserRound, Trash2, Download, Upload, LogOut } from "lucide-react";
import { Logo } from "../components/UI";
import { loadHousehold, STORAGE_KEY } from "../services/profileStorage";
import {
  PANTRY_INITIALIZED_KEY,
  PANTRY_STORAGE_KEY,
  STARTER_PANTRY_KEY,
  loadPantry,
} from "../services/pantryStorage";
import { loadRecipeBook, RECIPE_BOOK_KEY } from "../services/recipeBookStorage";
import {
  loadShoppingList,
  SHOPPING_LIST_STORAGE_KEY,
} from "../services/shoppingListStorage";
import {
  createDataExport,
  DATA_IMPORTED_EVENT,
  parseDataImport,
  prepareImportedData,
  saveImportedData,
} from "../services/dataPortability";

export function Settings({ go }) {
  const [resetError, setResetError] = useState("");
  const [exportError, setExportError] = useState("");
  const [importError, setImportError] = useState("");
  const [importSuccess, setImportSuccess] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [pendingImport, setPendingImport] = useState(null);
  const fileInput = useRef(null);

  function exportData() {
    setExportError("");
    try {
      const contents = JSON.stringify(
        createDataExport({
          household: loadHousehold(),
          pantry: loadPantry(),
          shoppingList: loadShoppingList(),
          recipeBook: loadRecipeBook(),
        }),
        null,
        2,
      );
      const url = URL.createObjectURL(
        new Blob([contents], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `smartpantry-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("SmartPantry: não foi possível exportar os dados", error);
      setExportError("Não foi possível exportar os dados. Tenta novamente.");
    }
  }

  async function selectImportFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImportError("");
    setImportSuccess("");
    setPendingImport(null);
    try {
      setPendingImport(parseDataImport(await file.text()));
    } catch (error) {
      console.error("SmartPantry: não foi possível ler o ficheiro de importação", error);
      setImportError(
        error instanceof Error
          ? error.message
          : "Não foi possível ler o ficheiro. Verifica o formato e tenta novamente.",
      );
    }
  }

  function importData(mode) {
    const confirmed = window.confirm(
      mode === "overwrite"
        ? "Substituir todos os dados atuais pelos dados deste ficheiro?"
        : "Combinar os dados deste ficheiro com os dados atuais? Em caso de conflito, será usada a versão do ficheiro.",
    );
    if (!confirmed) return;

    setImportError("");
    try {
      const current = {
        household: loadHousehold(),
        pantry: loadPantry(),
        shoppingList: loadShoppingList(),
        recipeBook: loadRecipeBook(),
      };
      saveImportedData(
        window.localStorage,
        prepareImportedData(pendingImport, current, mode),
      );
      window.dispatchEvent(new Event(DATA_IMPORTED_EVENT));
      setPendingImport(null);
      setImportSuccess("Dados importados com sucesso.");
    } catch (error) {
      console.error("SmartPantry: não foi possível importar os dados", error);
      setImportError(
        "Não foi possível importar os dados. Verifica as permissões e o espaço disponível no armazenamento e tenta novamente.",
      );
    }
  }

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
        STARTER_PANTRY_KEY,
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

  function logout() {
    try {
      window.sessionStorage.removeItem("smartpantry:demo-session");
      go("landing");
    } catch (error) {
      console.error("SmartPantry: não foi possível terminar a sessão", error);
      setLogoutError("Não foi possível terminar a sessão. Tenta novamente.");
    }
  }

  const rows = [
    ["manage-profiles", UserRound, "Perfil e preferências", () => go("profiles")],
    ["export-json", Download, "Exportar dados JSON", exportData],
    ["import-json", Upload, "Importar dados JSON", () => fileInput.current?.click()],
    ["logout", LogOut, "Terminar sessão", logout],
    ["reset-data", Trash2, "Repor dados", resetData],
  ];

  return (
    <section className="screen settings" aria-labelledby="settings-heading">
      <div className="settings-hero">
        <button aria-label="Fechar menu" onClick={() => go("dashboard")}>
          <X size={22} />
        </button>
        <Logo compact />
      </div>
      <div className="settings-panel">
        <h1 id="settings-heading">Configurações</h1>
        {rows.map(([id, Icon, label, fn]) => (
          <button
            key={label}
            onClick={fn}
            data-testid={`settings-${id}`}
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
        {exportError && <p role="alert">{exportError}</p>}
        {importError && <p role="alert">{importError}</p>}
        {importSuccess && (
          <p role="status" data-testid="import-success">
            {importSuccess}
          </p>
        )}
        {logoutError && <p role="alert">{logoutError}</p>}
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label="Ficheiro JSON para importar"
          data-testid="import-json-file"
          hidden
          onChange={selectImportFile}
        />
        {pendingImport && (
          <div className="settings-import-options">
            <p>Ficheiro válido. Como queres restaurar os dados?</p>
            <button type="button" onClick={() => importData("overwrite")}>
              Substituir dados atuais
            </button>
            <button type="button" onClick={() => importData("merge")}>
              Combinar com dados atuais
            </button>
            <button type="button" onClick={() => setPendingImport(null)}>
              Cancelar importação
            </button>
          </div>
        )}
        <small>Smart Pantry </small>
      </div>
    </section>
  );
}
