import React, { useEffect, useState } from "react";
import { Plus, Minus, X } from "lucide-react";
import { Dots } from "../components/UI";
import { dietLabel } from "../services/profileStorage";
const diets = [
  "Mediterrânica",
  "Vegetarian",
  "Vegan",
  "Omnívora",
  "Pescetariana",
  "Sem glúten",
];
const blank = {
  name: "",
  servings: 4,
  diet: "Mediterrânica",
  allergies: [],
  excluded: [],
};
function Chips({ items, onChange, placeholder, testid }) {
  const [text, setText] = useState("");
  function add() {
    const v = text.trim();
    if (v && !items.some((x) => x.toLowerCase() === v.toLowerCase()))
      onChange([...items, v]);
    setText("");
  }
  return (
    <div>
      <div className="chips">
        {items.map((x) => (
          <span className="chip" key={x}>
            {x}
            <button
              type="button"
              aria-label={`Remover ${x}`}
              onClick={() => onChange(items.filter((y) => y !== x))}
            >
              <X size={13} />
            </button>
          </span>
        ))}
      </div>
      <div className="chip-entry">
        <input
          data-testid={testid}
          aria-label={placeholder}
          placeholder={placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          onClick={add}
          aria-label={`Adicionar ${placeholder}`}
        >
          <Plus size={17} />
        </button>
      </div>
    </div>
  );
}
export function ProfileForm({
  initial,
  mode = "onboarding",
  onSave,
  onCancel,
}) {
  const [form, setForm] = useState(initial || blank),
    [errors, setErrors] = useState({});
  useEffect(() => {
    setForm(initial || blank);
    setErrors({});
  }, [initial]);
  function patch(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }
  function submit(e) {
    e.preventDefault();
    const result = onSave(form);
    if (!result.ok) setErrors(result.errors);
  }
  return (
    <section className="screen profile-form">
      {mode === "onboarding" && <Dots active={0} />}
      <h1>
        {mode === "onboarding"
          ? "Vamos personalizar a tua experiência"
          : mode === "edit"
            ? "Editar perfil"
            : "Criar novo perfil"}
      </h1>
      <p className="subtitle">
        Define as tuas preferências para receberes receitas mais adequadas.
      </p>
      <form onSubmit={submit} noValidate>
        <label>
          Nome do perfil
          <input
            data-testid="profile-name"
            value={form.name}
            onChange={(e) => patch("name", e.target.value)}
            placeholder="Família"
            aria-invalid={!!errors.name}
          />
          {errors.name && (
            <small className="error" role="alert">
              {errors.name}
            </small>
          )}
        </label>
        <label>
          Nº de porções
          <div className="stepper">
            <button
              type="button"
              aria-label="Diminuir porções"
              onClick={() => patch("servings", Number(form.servings) - 1)}
            >
              <Minus size={17} />
            </button>
            <input
              data-testid="profile-servings"
              type="number"
              min="1"
              max="30"
              value={form.servings}
              onChange={(e) => patch("servings", e.target.value)}
              aria-invalid={!!errors.servings}
            />
            <button
              type="button"
              aria-label="Aumentar porções"
              onClick={() => patch("servings", Number(form.servings) + 1)}
            >
              <Plus size={17} />
            </button>
          </div>
          {errors.servings && (
            <small className="error" role="alert">
              {errors.servings}
            </small>
          )}
        </label>
        <label>
          Tipo de dieta
          <select
            data-testid="profile-diet"
            value={form.diet}
            onChange={(e) => patch("diet", e.target.value)}
          >
            {diets.map((x) => (
              <option key={x} value={x}>
                {dietLabel(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Alergias alimentares
          <Chips
            items={form.allergies}
            onChange={(v) => patch("allergies", v)}
            placeholder="Adicionar alergia"
            testid="profile-allergy"
          />
        </label>
        <label>
          Alimentos a excluir
          <Chips
            items={form.excluded}
            onChange={(v) => patch("excluded", v)}
            placeholder="Adicionar ingrediente"
            testid="profile-excluded"
          />
        </label>
        <div className="form-actions">
          <button className="primary" data-testid="save-profile" type="submit">
            {mode === "onboarding" ? "Guardar e continuar" : "Guardar perfil"}
          </button>
          {mode !== "onboarding" && (
            <button type="button" className="outline" onClick={onCancel}>
              Cancelar
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
