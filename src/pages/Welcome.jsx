import React, { useState } from "react";
import { ShoppingBasket, Utensils, Sparkles, Timer } from "lucide-react";
import { Logo, Dots, PantryArt } from "../components/UI";
const features = [
  [ShoppingBasket, "Gerir a despensa", "Controla produtos e validades."],
  [Utensils, "Descobrir receitas", "Com o que já tens em casa."],
  [Sparkles, "Criar receitas com IA", "Usa sobras e evita desperdício."],
  [Timer, "Cozinhar passo a passo", "Com temporizadores (Modo Cozinha)."],
];
export function Landing({ go }) {
  return (
    <section className="screen landing">
      <Logo />
      <PantryArt />
      <h1>
        A tua cozinha
        <br />
        mais inteligente
      </h1>
      <p>
        Gere a tua despensa, evita o desperdício e descobre receitas
        personalizadas com IA.
      </p>
      <Dots />
      <div className="bottom">
        <button className="primary" onClick={() => go("signup")}>
          Criar conta gratuita
        </button>
        <button className="outline" onClick={() => go("login")}>
          Entrar
        </button>
        <button className="textlink" onClick={() => go("about")}>
          Saber mais
        </button>
      </div>
    </section>
  );
}
export function About({ go }) {
  const [slide, setSlide] = useState(0);
  return (
    <section className="screen about">
      <h1>
        O que é o<br />
        SmartPantry?
      </h1>
      <p>É a tua assistente de cozinha inteligente que te ajuda a:</p>
      <div className="features">
        {features.map(([Icon, title, detail]) => (
          <div className="feature" key={title}>
            <Icon size={28} />
            <div>
              <strong>{title}</strong>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </div>
      <div className="bottom">
        <Dots active={slide} count={3} />
        <button
          className="primary"
          onClick={() => (slide < 2 ? setSlide(slide + 1) : go("onboarding"))}
        >
          {slide < 2 ? "Continuar" : "Começar agora"}
        </button>
      </div>
    </section>
  );
}
