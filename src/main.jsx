import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { HouseholdProvider, useHousehold } from "./context/HouseholdContext";
import { AppShell } from "./components/UI";
import { Landing, About } from "./pages/Welcome";
import { Auth } from "./pages/Auth";
import { ProfileForm } from "./pages/ProfileForm";
import { Dashboard } from "./pages/Dashboard";
import { Profiles } from "./pages/Profiles";
import { Settings } from "./pages/Settings";
import { Pantry } from "./pages/Pantry";
import { Recipes } from "./pages/Recipes";
import { ShoppingList } from "./pages/ShoppingList";
import { RecipeBook } from "./pages/RecipeBook";
import { Notifications } from "./pages/Notifications";
import { PantryProvider } from "./context/PantryContext";
import { ShoppingListProvider } from "./context/ShoppingListContext";
import { RecipeBookProvider } from "./context/RecipeBookContext";
import "./styles/app.css";

function App() {
  const { profiles, createProfile } = useHousehold();
  const [page, setPage] = useState(() =>
    profiles.length ? "dashboard" : "landing",
  );
  useEffect(() => {
    if (
      profiles.length === 0 &&
      ["dashboard", "profiles", "settings", "pantry", "recipes", "recipe-book", "shopping"].includes(page)
    )
      setPage("onboarding");
  }, [profiles.length, page]);
  function go(p) {
    setPage(p);
    window.scrollTo(0, 0);
  }
  const order = ["landing", "about", "signup", "login"];
  const index = order.indexOf(page);
  const back =
    index > 0
      ? () => go(order[index - 1])
      : page === "onboarding"
        ? () => go("landing")
        : page === "future"
          ? () => go("dashboard")
          : null;
  const next =
    index >= 0 && index < order.length - 1 ? () => go(order[index + 1]) : null;
  return (
    <div className="site">
      <AppShell back={back} next={next}>
        {page === "landing" ? (
          <Landing go={go} />
        ) : page === "about" ? (
          <About go={go} />
        ) : page === "signup" || page === "login" ? (
          <Auth key={page} mode={page} go={go} />
        ) : page === "onboarding" ? (
          <ProfileForm
            mode="onboarding"
            onSave={(values) => {
              const result = createProfile(values);
              if (result.ok) go("dashboard");
              return result;
            }}
          />
        ) : page === "dashboard" ? (
          <Dashboard go={go} />
        ) : page === "profiles" ? (
          <Profiles go={go} />
        ) : page === "settings" ? (
          <Settings go={go} />
        ) : page === "pantry" ? (
          <Pantry go={go} />
        ) : page === "recipes" ? (
          <Recipes go={go} />
        ) : page === "recipe-book" ? (
          <RecipeBook go={go} />
        ) : page === "shopping" ? (
          <ShoppingList go={go} />
        ) : page === "notifications" ? (
          <Notifications go={go} />
        ) : (
          <section className="screen placeholder">
            <h1>Em desenvolvimento</h1>
            <p>Esta funcionalidade será adicionada nas próximas sprints.</p>
            <button className="primary" onClick={() => go("dashboard")}>
              Voltar ao início
            </button>
          </section>
        )}
      </AppShell>
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <HouseholdProvider>
    <PantryProvider>
      <ShoppingListProvider>
        <RecipeBookProvider>
          <App />
        </RecipeBookProvider>
      </ShoppingListProvider>
    </PantryProvider>
  </HouseholdProvider>,
);
