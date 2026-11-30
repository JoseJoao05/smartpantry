import React, { useState } from "react";
import { ChefHat } from "lucide-react";

/**
 * Imagem de uma receita. Se o link não carregar (muitos links da API-Receitas
 * apontam para redes sociais e já não funcionam), mostra um ícone no lugar.
 * Receitas sem imagem não mostram nada.
 */
export function RecipeImage({ src, alt, className = "", testId }) {
  const [failed, setFailed] = useState(false);
  if (!src) return null;
  if (failed) {
    return (
      <div
        className={`recipe-image recipe-image-empty ${className}`}
        role="img"
        aria-label={`Sem imagem para ${alt}`}
        data-testid={testId ? `${testId}-placeholder` : undefined}
      >
        <ChefHat size={28} aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      className={`recipe-image ${className}`}
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      data-testid={testId}
    />
  );
}
