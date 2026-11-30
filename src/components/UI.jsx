import React from "react";
import {
  ChefHat,
  ArrowLeft,
  ArrowRight,
  House,
  ShoppingBasket,
  BookOpen,
  BookHeart,
  Ellipsis,
} from "lucide-react";
export function Logo({ compact = false }) {
  return (
    <div className={`logo ${compact ? "compact" : ""}`}>
      <ChefHat strokeWidth={1.7} />
      <strong>SmartPantry</strong>
    </div>
  );
}
export function Dots({ active = 0, count = 4 }) {
  return (
    <div className="dots">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={active === i ? "active" : ""} />
      ))}
    </div>
  );
}
export function AppShell({ children, back, next }) {
  return (
    <main className="app-shell">
      {(back || next) && (
        <div className="page-arrows">
          {back && (
            <button aria-label="Voltar" title="Voltar" onClick={back}>
              <ArrowLeft size={18} />
            </button>
          )}
          {next && (
            <button aria-label="Seguinte" title="Seguinte" onClick={next}>
              <ArrowRight size={18} />
            </button>
          )}
        </div>
      )}
      {children}
    </main>
  );
}
export function BottomNav({ current = "home", onNavigate }) {
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      {[
        [House, "Início", "home"],
        [ShoppingBasket, "Despensa", "pantry"],
        [BookHeart, "Receitas", "recipes"],
        [BookOpen, "Livro", "book"],
        [Ellipsis, "Mais", "settings"],
      ].map(([Icon, label, key]) => (
        <button
          key={key}
          data-testid={`nav-${key}`}
          className={current === key ? "selected" : ""}
          onClick={() => onNavigate(key)}
        >
          <Icon size={18} />
          <small>{label}</small>
        </button>
      ))}
    </nav>
  );
}
export function PantryArt() {
  return (
    <div className="art">
      <span className="art-leaf left">🌿</span>
      <div className="fridge">
        <div className="fridge-shelf">🥫 🧃 🥛</div>
        <div className="fridge-shelf">🍊 🥬 🍎</div>
        <div className="fridge-shelf">🥦 🍋 🥕</div>
      </div>
      <span className="art-leaf right">🌿</span>
    </div>
  );
}
