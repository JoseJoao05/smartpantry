import React, { useState } from "react";
import { Menu, Bell, ChefHat, ChevronRight, ChevronDown, ShoppingCart } from "lucide-react";
import { BottomNav } from "../components/UI";
import { useHousehold } from "../context/HouseholdContext";
import { usePantry } from "../context/PantryContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { useRecipeBook } from "../context/RecipeBookContext";
import { isExpiringSoon, daysUntil } from "../services/pantryStorage";
import { expiryLabel } from "./Pantry";
import { dietLabel } from "../services/profileStorage";
import { getNotifications } from "../services/notifications";
export function Dashboard({ go }) {
  const { activeProfile, profiles, switchProfile } = useHousehold();
  const { products } = usePantry();
  const { items } = useShoppingList();
  const { recipes } = useRecipeBook();
  const notificationCount = getNotifications({ products, items, recipes }).length;
  const shoppingCount = items.filter((item) => !item.checked).length;
  const [selectOpen, setSelectOpen] = useState(false);
  const expiring = products
    .filter(isExpiringSoon)
    .sort((a, b) => daysUntil(a.expiresAt) - daysUntil(b.expiresAt));
  return (
    <section className="screen dashboard">
      <header className="dash-head">
        <button aria-label="Abrir menu" onClick={() => go("settings")}>
          <Menu size={22} />
        </button>
        <span className="dash-logo">
          <ChefHat size={19} />
          SmartPantry
        </span>
        <div className="header-actions">
          <button
            className="shopping-cart-trigger"
            aria-label={`Lista de compras${shoppingCount ? ` (${shoppingCount} por comprar)` : ""}`}
            data-testid="shopping-list-icon"
            onClick={() => go("shopping")}
          >
            <ShoppingCart size={19} />
            {shoppingCount > 0 && (
              <span className="notification-badge" aria-hidden="true">
                {shoppingCount > 9 ? "9+" : shoppingCount}
              </span>
            )}
          </button>
          <button
            className="notification-trigger"
            aria-label={`Notificações${notificationCount ? ` (${notificationCount})` : ""}`}
            onClick={() => go("notifications")}
          >
            <Bell size={19} />
            {notificationCount > 0 && (
              <span className="notification-badge" aria-hidden="true">
                {notificationCount > 9 ? "9+" : notificationCount}
              </span>
            )}
          </button>
        </div>
      </header>
      <div className="dashboard-content">
        <h1>Olá, {activeProfile?.name}! 👋</h1>
        <p>Aqui está um resumo da tua cozinha.</p>
        <button
          className="active-selector"
          data-testid="active-profile"
          onClick={() => setSelectOpen(!selectOpen)}
        >
          Perfil: <strong>{activeProfile?.name}</strong>
          <ChevronDown size={16} />
        </button>
        {selectOpen && (
          <div className="profile-picker">
            {profiles.map((p) => (
              <button
                data-testid={`switch-${p.name}`}
                key={p.id}
                onClick={() => {
                  switchProfile(p.id);
                  setSelectOpen(false);
                }}
              >
                {p.name} {p.id === activeProfile?.id ? "✓" : ""}
              </button>
            ))}
            <button onClick={() => go("profiles")}>Gerir perfis</button>
          </div>
        )}
        <div className="stat-grid">
          <button
            className="stat green"
            data-testid="stat-products"
            onClick={() => go("pantry")}
          >
            <b>{products.length}</b>
            <span>
              Produtos
              <br />
              na despensa
            </span>
          </button>
          <div className="stat pink">
            <b data-testid="stat-expiring">{expiring.length}</b>
            <span>
              A expirar
              <br />
              (≤ 2 dias)
            </span>
          </div>
          <button className="stat blue" onClick={() => go("shopping")}>
            <b>{items.length}</b>
            <span>
              Itens
              <br />
              na lista de compras
            </span>
          </button>
          <button className="stat lilac" onClick={() => go("recipe-book")}>
            <b>{recipes.length}</b>
            <span>
              Receitas
              <br />
              guardadas
            </span>
          </button>
        </div>
        <h2>A expirar em breve</h2>
        <div className="expiring-list" data-testid="expiring-list">
          {expiring.length === 0 ? (
            <div className="empty-alert">Nenhum produto a expirar. 🌱</div>
          ) : (
            expiring.map((p) => (
              <div
                key={p.id}
                className="expiring-item expiring-soon"
                data-testid={`expiring-${p.name}`}
              >
                <strong>{p.name}</strong>
                <small>
                  {p.quantity} {p.unit} · {expiryLabel(p)}
                </small>
              </div>
            ))
          )}
        </div>
        <div className="profile-summary">
          <h2>Preferências do perfil</h2>
          <p>
            <b>Porções:</b> {activeProfile?.servings}
          </p>
          <p>
            <b>Dieta:</b> {dietLabel(activeProfile?.diet)}
          </p>
          <p>
            <b>Alergias:</b> {activeProfile?.allergies.join(", ") || "Nenhuma"}
          </p>
          <p>
            <b>Excluídos:</b> {activeProfile?.excluded.join(", ") || "Nenhum"}
          </p>
          <button className="outline" onClick={() => go("profiles")}>
            Gerir perfis <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <BottomNav
        current="home"
        onNavigate={(key) =>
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
          )
        }
      />
    </section>
  );
}
