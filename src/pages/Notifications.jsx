import React from "react";
import { Bell, ChevronLeft, ChevronRight, CircleCheck } from "lucide-react";
import { BottomNav } from "../components/UI";
import { usePantry } from "../context/PantryContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { useRecipeBook } from "../context/RecipeBookContext";
import { getNotifications } from "../services/notifications";

const notificationLabels = {
  expiry: "Validade",
  stock: "Despensa",
  shopping: "Compras",
  recipe: "Receitas",
};

export function Notifications({ go }) {
  const { products } = usePantry();
  const { items } = useShoppingList();
  const { recipes } = useRecipeBook();
  const notifications = getNotifications({ products, items, recipes });

  function navigate(key) {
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
  }

  return (
    <section className="screen notifications">
      <header className="sub-head notifications-head">
        <button aria-label="Voltar ao painel" onClick={() => go("dashboard")}>
          <ChevronLeft size={20} />
        </button>
        <div>
          <strong>Notificações</strong>
          <small>
            {notifications.length} {notifications.length === 1 ? "aviso" : "avisos"}
          </small>
        </div>
      </header>
      <div className="notifications-content">
        {notifications.length === 0 ? (
          <div className="notifications-empty" data-testid="notifications-empty">
            <CircleCheck size={34} />
            <strong>Está tudo em ordem</strong>
            <p>Não há avisos sobre a despensa ou a lista de compras.</p>
          </div>
        ) : (
          <div className="notification-list" data-testid="notification-list">
            {notifications.map((notification) => (
              <button
                className={`notification-card notification-${notification.type}`}
                data-testid={`notification-${notification.type}`}
                key={notification.id}
                onClick={() => go(notification.destination)}
              >
                <span className="notification-icon" aria-hidden="true">
                  <Bell size={18} />
                </span>
                <span className="notification-copy">
                  <small>{notificationLabels[notification.type]}</small>
                  <strong>{notification.title}</strong>
                  <span>{notification.message}</span>
                </span>
                <ChevronRight className="notification-arrow" size={18} />
              </button>
            ))}
          </div>
        )}
      </div>
      <BottomNav current="home" onNavigate={navigate} />
    </section>
  );
}
