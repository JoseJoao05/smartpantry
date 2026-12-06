import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  Check,
  CircleCheck,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  CookingPot,
  Droplets,
  Flame,
  Home,
  Hourglass,
  ListOrdered,
  Pause,
  Play,
  RotateCcw,
  Salad,
  Slice,
  Soup,
  Timer,
  Utensils,
} from "lucide-react";
import { useRecipeBook } from "../context/RecipeBookContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { usePantry } from "../context/PantryContext";
import {
  applyConsumption,
  createTimer,
  formatClock,
  parseStepDuration,
  pauseTimer,
  planConsumption,
  plainText,
  remainingSeconds,
  resetTimer,
  startTimer,
  stepIngredients,
  tickTimer,
} from "../services/cookMode";

/** Ícone do passo a partir do que se faz nele. */
function StepIcon({ text }) {
  const t = plainText(text);
  const Icon = /\blav|corrente|escorr/.test(t)
    ? Droplets
    : /forno|\bass[ae]|grelh|tost/.test(t)
      ? Flame
      : /cort|pic[ae]|fatia|ral[ae]/.test(t)
        ? Slice
        : /descans|repous|aguard|leved|arrefe/.test(t)
          ? Hourglass
          : /ferv|coz|cozinh|refog|frit|salte|frigideira|tacho|panela|aquec/.test(t)
            ? CookingPot
            : /serv|emprat|decor/.test(t)
              ? Utensils
              : /salada|tempere|temper/.test(t)
                ? Salad
                : Soup;
  return <Icon size={30} aria-hidden="true" />;
}

/** Som curto quando o tempo acaba (o áudio é desbloqueado no toque em "Começar"). */
function beep(context) {
  if (!context) return;
  try {
    context.resume?.();
    [0, 0.35, 0.7].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = context.currentTime + offset;
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.32);
    });
  } catch {
    // sem som: o alerta visual continua a aparecer
  }
}

const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const isInvalidConsumedQuantity = (amount) =>
  amount !== null && (!Number.isFinite(amount) || amount < 0);

function TimerPanel({ timer, now, onToggle, onReset, onContinue }) {
  const remaining = remainingSeconds(timer, now);

  if (timer.status === "finished" && !timer.dismissed) {
    return (
      <div className="cook-timer finished" data-testid="cook-timer" data-state="finished">
        <div className="cook-ring cook-ring-alert" role="alert" data-testid="cook-timer-finished">
          <Bell className="cook-alert-icon" aria-hidden="true" />
          <strong>Tempo terminou!</strong>
        </div>
        <div className="cook-timer-actions">
          <button type="button" className="outline" data-testid="cook-timer-reset" onClick={onReset}>
            <RotateCcw size={16} /> Reiniciar
          </button>
          <button type="button" className="primary" data-testid="cook-timer-continue" onClick={onContinue}>
            <ArrowRight size={16} /> Continuar
          </button>
        </div>
      </div>
    );
  }

  const progress = timer.duration ? remaining / timer.duration : 0;
  return (
    <div className={`cook-timer ${timer.status}`} data-testid="cook-timer" data-state={timer.status}>
      <div className="cook-ring">
        <svg className="cook-ring-svg" viewBox="0 0 120 120" aria-hidden="true">
          <circle className="cook-ring-track" cx="60" cy="60" r={RING_RADIUS} />
          <circle
            className="cook-ring-progress"
            cx="60"
            cy="60"
            r={RING_RADIUS}
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - progress)}
          />
        </svg>
        <div className="cook-ring-label" role="timer" aria-live="off">
          <strong data-testid="cook-timer-remaining">{formatClock(remaining)}</strong>
          <small>{formatClock(timer.duration)}</small>
        </div>
      </div>
      <div className="cook-timer-actions round">
        <button
          type="button"
          className="cook-round-button main"
          data-testid="cook-ring-toggle"
          aria-label={timer.status === "running" ? "Pausar temporizador" : "Retomar temporizador"}
          disabled={timer.status === "finished"}
          onClick={onToggle}
        >
          {timer.status === "running" ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button
          type="button"
          className="cook-round-button"
          data-testid="cook-timer-reset"
          aria-label="Reiniciar temporizador"
          onClick={onReset}
        >
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
}

/**
 * Cook Mode: passos da receita um a um, só com os ingredientes do passo ativo,
 * e temporizadores (iniciar, pausar, reiniciar) para os passos com tempo.
 * No fim prepara um resumo para confirmar o consumo antes de atualizar a despensa.
 */
export function CookMode({ recipe, onExit, onHome }) {
  const { products, updateProduct, deleteProduct } = usePantry();
  const { recipes: savedRecipes, saveRecipe, markPrepared } = useRecipeBook();
  const { addItem } = useShoppingList();
  const steps = useMemo(
    () =>
      (recipe.steps ?? []).map((text) => ({
        text,
        duration: parseStepDuration(text),
        ingredients: stepIngredients(recipe, text),
      })),
    [recipe],
  );
  const [phase, setPhase] = useState("intro"); // intro · steps · summary · final
  const [consumptionPlan, setConsumptionPlan] = useState([]);
  const [insufficientIngredients, setInsufficientIngredients] = useState([]);
  const [saveRecipeOnCompletion, setSaveRecipeOnCompletion] = useState(false);
  // Resultado do desconto na despensa: { removed: [{ name, unit }], notDeducted: [], savedRecipeId }
  const [outcome, setOutcome] = useState(null);
  const [addedToList, setAddedToList] = useState(false);
  const [index, setIndex] = useState(0);
  const [timers, setTimers] = useState(() =>
    Object.fromEntries(
      steps.flatMap((step, i) => (step.duration ? [[i, createTimer(step.duration)]] : [])),
    ),
  );
  const [now, setNow] = useState(() => Date.now());
  const hasInvalidConsumption = consumptionPlan.some((row) =>
    isInvalidConsumedQuantity(row.amount),
  );
  const audioRef = useRef(null);
  const screenRef = useRef(null);
  const touchX = useRef(null);
  const completionStarted = useRef(false);

  const step = steps[index];
  const timer = timers[index];
  const isLast = index === steps.length - 1;
  const anyRunning = Object.values(timers).some((t) => t.status === "running");
  const timedSteps = steps.filter((s) => s.duration).length;

  // Relógio: só corre enquanto houver um temporizador ativo.
  useEffect(() => {
    if (!anyRunning) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [anyRunning]);

  // Temporizadores que chegaram a zero: alerta visual, vibração e som.
  useEffect(() => {
    const ended = Object.entries(timers).filter(
      ([, t]) => t.status === "running" && now >= t.endsAt,
    );
    if (!ended.length) return;
    setTimers((old) => {
      const next = { ...old };
      ended.forEach(([i]) => {
        next[i] = tickTimer(next[i], now);
      });
      return next;
    });
    try {
      navigator.vibrate?.([300, 150, 300]);
    } catch {
      // sem vibração
    }
    beep(audioRef.current);
  }, [now, timers]);

  // Mantém o ecrã ligado enquanto se cozinha (quando o browser deixa).
  useEffect(() => {
    if (phase !== "steps" || !navigator.wakeLock) return undefined;
    let lock = null;
    const request = () =>
      navigator.wakeLock
        .request("screen")
        .then((l) => {
          lock = l;
        })
        .catch(() => {});
    const onVisible = () => document.visibilityState === "visible" && request();
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [phase]);

  useEffect(() => () => audioRef.current?.close?.().catch(() => {}), []);

  function goTo(i) {
    setIndex(Math.max(0, Math.min(steps.length - 1, i)));
    screenRef.current?.scrollTo?.(0, 0);
  }

  // Setas do teclado para mudar de passo.
  useEffect(() => {
    if (phase !== "steps") return undefined;
    const onKey = (event) => {
      if (event.key === "ArrowRight") goTo(index + 1);
      if (event.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function updateTimer(i, change) {
    setTimers((old) => ({ ...old, [i]: change(old[i]) }));
  }
  function toggleTimer() {
    const at = Date.now();
    setNow(at);
    updateTimer(index, (t) => (t.status === "running" ? pauseTimer(t, at) : startTimer(t, at)));
  }

  const findSaved = () =>
    savedRecipes.find(
      (saved) =>
        saved.id === recipe.id ||
        String(saved.name).trim().toLowerCase() === String(recipe.name).trim().toLowerCase(),
    );

  function confirmMealCompletion(depletePantry = true) {
    if (completionStarted.current || outcome || hasInvalidConsumption) return;
    const plan = consumptionPlan.filter((row) => row.productIds.length);
    const insufficient = depletePantry
      ? plan.filter((row) => row.amount !== null && row.amount > row.available)
      : [];
    if (insufficient.length) {
      setInsufficientIngredients(insufficient.map((row) => row.ingredient));
      return;
    }
    completionStarted.current = true;
    setInsufficientIngredients([]);
    const byId = new Map(products.map((product) => [product.id, product]));
    const notDeducted = depletePantry
      ? plan.filter((row) => row.amount === null).map((row) => row.ingredient)
      : [];
    const removed = [];
    let removals = [];
    if (depletePantry) {
      const rows = plan.map((row) => ({ ...row, amount: row.amount ?? 0 }));
      const { updates, removals: depletedIds } = applyConsumption(products, rows);
      removals = depletedIds;
      updates.forEach(({ id, quantity }) => {
        const product = byId.get(id);
        updateProduct(id, { ...product, expiresAt: product.expiresAt || "", quantity });
      });
      removals.forEach((id) => deleteProduct(id));
      removals.forEach((id) => {
        const product = byId.get(id);
        if (product && !removed.some((item) => item.name.toLowerCase() === product.name.toLowerCase())) {
          removed.push({ name: product.name, unit: product.unit });
        }
      });
    }
    const stillThere = (name) =>
      products.some(
        (product) =>
          !removals.includes(product.id) && product.name.toLowerCase() === name.toLowerCase(),
      );

    let saved = findSaved();
    if (!saved && saveRecipeOnCompletion) {
      const { overlap, conflicts, usesExpiringProduct, ...clean } = recipe;
      const result = saveRecipe({
        ...clean,
        source: recipe.source === "AI" ? "AI" : "Catalog",
      });
      saved = result.recipe;
    }
    if (saved) markPrepared(saved.id);
    setOutcome({
      removed: removed.filter((item) => !stillThere(item.name)),
      notDeducted,
      pantryUpdated: depletePantry,
      savedRecipeId: saved?.id ?? null,
    });
    setPhase("final");
  }

  /** O último passo abre o resumo; a despensa só é alterada após confirmação. */
  function finishCooking() {
    if (phase === "summary" || outcome) return;
    setConsumptionPlan(planConsumption(recipe, products));
    setPhase("summary");
  }

  function addRemovedToShoppingList() {
    outcome.removed.forEach(({ name, unit }) =>
      addItem({ name, quantity: 1, unit: unit || "un", checked: false }),
    );
    setAddedToList(true);
  }

  function begin() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext && !audioRef.current) audioRef.current = new AudioContext();
    } catch {
      audioRef.current = null;
    }
    setPhase("steps");
  }

  if (phase === "intro") {
    return (
      <section className="screen cook-mode cook-intro" data-testid="cook-mode-intro">
        <header className="sub-head">
          <button aria-label="Voltar à receita" data-testid="cook-mode-exit" onClick={onExit}>
            <ChevronLeft size={20} />
          </button>
        </header>
        <div className="cook-intro-hero">
          <ChefHat size={48} aria-hidden="true" />
          <h1>Cook Mode</h1>
          <h2>{recipe.name}</h2>
          <p>Segue os passos da receita de forma simples e focada.</p>
        </div>
        <ul className="cook-features">
          <li>
            <ListOrdered size={22} aria-hidden="true" />
            <div>
              <strong>Passo a passo</strong>
              <small>{steps.length} instruções sequenciais.</small>
            </div>
          </li>
          <li>
            <Timer size={22} aria-hidden="true" />
            <div>
              <strong>Temporizadores</strong>
              <small>
                {timedSteps
                  ? `Para as ações com tempo (${timedSteps} ${timedSteps === 1 ? "passo" : "passos"}).`
                  : "Para as ações com tempo."}
              </small>
            </div>
          </li>
          <li>
            <Soup size={22} aria-hidden="true" />
            <div>
              <strong>Ingredientes do passo</strong>
              <small>Apenas o que precisas agora.</small>
            </div>
          </li>
        </ul>
        <button type="button" className="primary" data-testid="cook-mode-begin" onClick={begin}>
          Começar
        </button>
      </section>
    );
  }

  // Alerta com os ingredientes que ficaram a 0 (aparece logo depois de terminar a receita).
  const depletedAlert = outcome?.removed?.length > 0 && (
    <div className="cook-depleted" role="alert" data-testid="cook-depleted-alert">
      <strong>
        <Bell size={18} aria-hidden="true" /> Ficaste sem {outcome.removed.length === 1 ? "este ingrediente" : "estes ingredientes"}:
      </strong>
      <ul>
        {outcome.removed.map(({ name }) => (
          <li key={name} data-testid={`cook-depleted-${name}`}>
            {name} <span>0</span>
          </li>
        ))}
      </ul>
      <small>Foram removidos da despensa.</small>
      <button
        type="button"
        className="outline"
        data-testid="cook-depleted-to-shopping"
        disabled={addedToList}
        onClick={addRemovedToShoppingList}
      >
        {addedToList ? "Adicionados à lista de compras" : "Adicionar à lista de compras"}
      </button>
    </div>
  );

  if (phase === "summary") {
    return (
      <section
        className="screen cook-mode cook-done cook-summary"
        data-testid="meal-completion-summary"
      >
        <header className="sub-head">
          <strong>Resumo da refeição</strong>
        </header>
        <div className="cook-done-hero compact">
          <h1>Refeição concluída</h1>
          <p data-testid="meal-completion-recipe">{recipe.name}</p>
        </div>
        <ul className="cook-consumed" data-testid="meal-completion-ingredients">
          {consumptionPlan.map((row) => (
            <li key={row.ingredient} data-testid={`meal-consumed-${row.ingredient}`}>
              <span className="cook-consumed-name">
                <strong>{row.ingredient}</strong>
                {isInvalidConsumedQuantity(row.amount) && (
                  <small
                    className="cook-consumed-error"
                    data-testid={`meal-consumed-error-${row.ingredient}`}
                  >
                    A quantidade consumida não pode ser negativa.
                  </small>
                )}
                {insufficientIngredients.includes(row.ingredient) && (
                  <small
                    className="cook-consumed-error"
                    role="alert"
                    data-testid={`meal-insufficient-${row.ingredient}`}
                  >
                    Stock insuficiente de {row.ingredient}: disponível {row.available} {row.unit}.
                  </small>
                )}
              </span>
              <span className="cook-consumed-amount">
                <input
                  type="number"
                  min="0"
                  step="any"
                  aria-invalid={isInvalidConsumedQuantity(row.amount) ? "true" : "false"}
                  aria-label={`Quantidade consumida de ${row.ingredient}`}
                  data-testid={`meal-consumed-input-${row.ingredient}`}
                  value={row.amount ?? ""}
                  onChange={(event) => {
                    const value =
                      event.target.value === "" ? null : Number(event.target.value);
                    setInsufficientIngredients([]);
                    setConsumptionPlan((current) =>
                      current.map((item) =>
                        item.ingredient === row.ingredient
                          ? { ...item, amount: value }
                          : item,
                      ),
                    );
                  }}
                />
                <span data-testid={`meal-consumed-unit-${row.ingredient}`}>
                  {row.unit || row.recipeQuantity}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {!findSaved() && (
          <label className="cook-save-option">
            <input
              type="checkbox"
              data-testid="meal-save-recipe-option"
              checked={saveRecipeOnCompletion}
              onChange={(event) => setSaveRecipeOnCompletion(event.target.checked)}
            />
            <span>Guardar {recipe.name} no Livro de Receitas</span>
          </label>
        )}
        <button
          type="button"
          className="primary"
          data-testid="meal-completion-confirm"
          disabled={hasInvalidConsumption}
          onClick={() => confirmMealCompletion(true)}
        >
          Confirmar e descontar da despensa
        </button>
        <button
          type="button"
          className="outline"
          data-testid="meal-completion-confirm-no-depletion"
          disabled={hasInvalidConsumption}
          onClick={() => confirmMealCompletion(false)}
        >
          Confirmar sem descontar da despensa
        </button>
        <button type="button" className="outline" onClick={onExit}>
          Voltar à receita
        </button>
      </section>
    );
  }

  if (phase === "final") {
    const saved = outcome?.savedRecipeId
      ? savedRecipes.find((item) => item.id === outcome.savedRecipeId)
      : null;
    const count = saved?.preparationCount || 0;
    return (
      <section className="screen cook-mode cook-done" data-testid="cook-mode-complete">
        <header className="sub-head">
          <strong>Refeição concluída</strong>
        </header>
        <div className="cook-done-hero">
          <span className="cook-done-check">
            <Check size={40} aria-hidden="true" />
          </span>
          <h1>Tudo pronto!</h1>
        </div>
        {depletedAlert}
        <ul className="cook-final-list">
          <li data-testid="cook-final-pantry">
            <CircleCheck size={20} aria-hidden="true" />
            <div>
              <strong>{outcome?.pantryUpdated ? "Despensa atualizada" : "Despensa sem alterações"}</strong>
              {outcome?.notDeducted?.length > 0 && (
                <small>Sem quantidade definida, não descontado: {outcome.notDeducted.join(", ")}.</small>
              )}
            </div>
          </li>
          {saved && (
            <li data-testid="cook-final-saved">
              <CircleCheck size={20} aria-hidden="true" />
              <div>
                <strong>Receita guardada</strong>
                <small>({count}.ª preparação)</small>
              </div>
            </li>
          )}
        </ul>
        <div className="cook-actions">
          <button
            type="button"
            className="primary"
            data-testid="cook-mode-home"
            onClick={() => (onHome ? onHome() : onExit())}
          >
            <Home size={18} /> Voltar ao painel
          </button>
          <button type="button" className="outline" data-testid="cook-mode-exit" onClick={onExit}>
            Voltar à receita
          </button>
        </div>
      </section>
    );
  }

  // Temporizador de outro passo que terminou enquanto se estava noutro passo.
  const endedElsewhere = Object.entries(timers).find(
    ([i, t]) => Number(i) !== index && t.status === "finished" && !t.dismissed,
  );
  const showTimerPanel = timer && timer.status !== "idle";
  const finishHere = isLast && !timer;

  let centerButton;
  if (timer) {
    const running = timer.status === "running";
    centerButton = (
      <button
        type="button"
        className="cook-play"
        data-testid={running ? "cook-timer-pause" : "cook-timer-start"}
        aria-label={running ? "Pausar temporizador" : "Iniciar temporizador"}
        disabled={timer.status === "finished"}
        onClick={toggleTimer}
      >
        {running ? <Pause size={26} /> : <Play size={26} />}
      </button>
    );
  } else if (finishHere) {
    centerButton = (
      <button
        type="button"
        className="cook-play"
        data-testid="cook-finish"
        aria-label="Concluir receita"
        onClick={() => finishCooking()}
      >
        <Check size={28} />
      </button>
    );
  } else {
    centerButton = (
      <button
        type="button"
        className="cook-play"
        aria-label="Este passo não tem temporizador"
        disabled
      >
        <Play size={26} />
      </button>
    );
  }

  return (
    <section
      ref={screenRef}
      className="screen cook-mode"
      data-testid="cook-mode"
      onTouchStart={(event) => {
        touchX.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        if (touchX.current === null) return;
        const dx = event.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (dx < -60) goTo(index + 1);
        if (dx > 60) goTo(index - 1);
      }}
    >
      <header className="sub-head cook-head">
        <button aria-label="Sair do Cook Mode" data-testid="cook-mode-exit" onClick={onExit}>
          <ChevronLeft size={20} />
        </button>
        <strong>Cook Mode</strong>
        {timer && (
          <span className={`cook-pill ${timer.status}`} data-testid="cook-timer-pill">
            <Timer size={14} aria-hidden="true" />
            {formatClock(remainingSeconds(timer, now))}
          </span>
        )}
      </header>

      <h1 className="cook-title">{recipe.name}</h1>
      <p className="cook-counter" data-testid="cook-step-counter">
        Passo {index + 1} de {steps.length}
      </p>
      <div className="cook-dots">
        {steps.map((_, i) => (
          <button
            type="button"
            key={i}
            className={i === index ? "active" : i < index ? "done" : ""}
            aria-label={`Ir para o passo ${i + 1}`}
            aria-current={i === index ? "step" : undefined}
            onClick={() => goTo(i)}
          />
        ))}
      </div>

      {endedElsewhere && (
        <button
          type="button"
          className="cook-banner"
          role="alert"
          data-testid="cook-timer-ended-elsewhere"
          onClick={() => goTo(Number(endedElsewhere[0]))}
        >
          <Bell size={16} aria-hidden="true" />
          Tempo terminou no passo {Number(endedElsewhere[0]) + 1}. Ver passo
        </button>
      )}

      <div className="cook-step-card" aria-live="polite">
        <StepIcon text={step.text} />
        <p data-testid="cook-step-text">{step.text}</p>
      </div>

      {showTimerPanel && (
        <TimerPanel
          timer={timer}
          now={now}
          onToggle={toggleTimer}
          onReset={() => updateTimer(index, resetTimer)}
          onContinue={() => {
            updateTimer(index, (t) => ({ ...t, dismissed: true }));
            if (isLast) finishCooking();
            else goTo(index + 1);
          }}
        />
      )}

      <h2 className="cook-section">Ingredientes deste passo</h2>
      {step.ingredients.length ? (
        <ul className="cook-ingredients" data-testid="cook-step-ingredients">
          {step.ingredients.map(({ name, quantity }) => (
            <li key={name} data-testid={`cook-step-ingredient-${name}`}>
              <span className="cook-ingredient-icon" aria-hidden="true">
                {name.charAt(0).toUpperCase()}
              </span>
              <div>
                <strong>{name}</strong>
                {quantity && <small>{quantity}</small>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cook-empty" data-testid="cook-step-no-ingredients">
          Este passo não precisa de ingredientes novos.
        </p>
      )}

      <nav className="cook-controls" aria-label="Navegação dos passos">
        <button
          type="button"
          className="cook-arrow"
          data-testid="cook-prev"
          aria-label="Passo anterior"
          disabled={index === 0}
          onClick={() => goTo(index - 1)}
        >
          <ChevronLeft size={22} />
        </button>
        {centerButton}
        {isLast && timer ? (
          <button
            type="button"
            className="cook-arrow"
            data-testid="cook-finish"
            aria-label="Concluir receita"
            onClick={() => finishCooking()}
          >
            <Check size={22} />
          </button>
        ) : (
          <button
            type="button"
            className="cook-arrow"
            data-testid="cook-next"
            aria-label="Passo seguinte"
            disabled={isLast}
            onClick={() => goTo(index + 1)}
          >
            <ChevronRight size={22} />
          </button>
        )}
      </nav>
    </section>
  );
}
