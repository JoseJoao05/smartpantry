import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, Edit3, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { BottomNav } from "../components/UI";
import { useHousehold } from "../context/HouseholdContext";
import { usePantry } from "../context/PantryContext";
import { useShoppingList } from "../context/ShoppingListContext";
import { UNITS, categoryLabel } from "../services/pantryStorage";

const blank = { name: "", quantity: 1, unit: "un" };

function daysFromToday(days) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + Number(days));
  return date.toISOString().slice(0, 10);
}

function ItemForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial || blank);
  const [errors, setErrors] = useState({});
  const patch = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  function submit(event) {
    event.preventDefault();
    const result = onSave(form);
    if (!result.ok) setErrors(result.errors);
  }
  return (
    <form className="shopping-form" onSubmit={submit} noValidate data-testid="shopping-item-form">
      <label>
        Nome do produto
        <input
          data-testid="shopping-name"
          aria-invalid={Boolean(errors.name)}
          value={form.name}
          onChange={(e) => patch("name", e.target.value)}
        />
        {errors.name && <small className="error" role="alert">{errors.name}</small>}
      </label>
      <div className="row-2">
        <label>
          Quantidade
          <input
            data-testid="shopping-quantity"
            type="number"
            min="0"
            step="any"
            aria-invalid={Boolean(errors.quantity)}
            value={form.quantity}
            onChange={(e) => patch("quantity", e.target.value)}
          />
        </label>
        <label>
          Unidade
          <select data-testid="shopping-unit" value={form.unit} onChange={(e) => patch("unit", e.target.value)}>
            {UNITS.map((unit) => <option key={unit}>{unit}</option>)}
          </select>
        </label>
      </div>
      {errors.quantity && <small className="error" role="alert">{errors.quantity}</small>}
      <div className="form-actions">
        <button className="primary" data-testid="save-shopping-item" type="submit">Guardar</button>
        <button className="outline" type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

function TransferForm({ items, onCancel, onComplete }) {
  const { categories, addCategory, addProduct } = usePantry();
  const [values, setValues] = useState(() =>
    Object.fromEntries(items.map((item) => [item.id, { category: categories[0] || "Other", quantity: item.quantity, expiresIn: "" }])),
  );
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState({}); // { [itemId]: "expiresIn" | "quantity" }
  const [newCategoryFor, setNewCategoryFor] = useState(null);
  const [newCategory, setNewCategory] = useState("");

  function patch(id, key, value) {
    setValues((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));
    setError("");
    setInvalid({});
  }
  function createCategory(id) {
    const result = addCategory(newCategory);
    if (!result.ok) return setError(result.error);
    patch(id, "category", result.category);
    setNewCategoryFor(null);
    setNewCategory("");
  }
  function confirm(event) {
    event.preventDefault();
    const withoutExpiry = items.filter((item) => !values[item.id].expiresIn);
    if (withoutExpiry.length) {
      setError("A data de validade é obrigatória");
      setInvalid(Object.fromEntries(withoutExpiry.map((item) => [item.id, "expiresIn"])));
      document.getElementById(`transfer-expiry-${withoutExpiry[0].id}`)?.focus();
      return;
    }
    const badQuantity = items.filter((item) => !Number.isFinite(Number(values[item.id].quantity)) || Number(values[item.id].quantity) <= 0);
    if (badQuantity.length) {
      setError("A quantidade deve ser superior a 0");
      setInvalid(Object.fromEntries(badQuantity.map((item) => [item.id, "quantity"])));
      document.getElementById(`transfer-quantity-${badQuantity[0].id}`)?.focus();
      return;
    }
    for (const item of items) {
      const details = values[item.id];
      const result = addProduct({
        name: item.name,
        unit: item.unit,
        quantity: details.quantity,
        category: details.category,
        expiresAt: daysFromToday(details.expiresIn),
      });
      if (!result.ok) {
        setError(Object.values(result.errors)[0] || "Não foi possível mover o item para a despensa");
        return;
      }
    }
    onComplete(items.map((item) => item.id));
  }
  return (
    <div className="transfer-panel" role="dialog" aria-label="Mover para a despensa">
      <div className="transfer-title">
        <h2>Mover para a despensa</h2>
        <button aria-label="Cancelar transferência" onClick={onCancel}><X size={20} /></button>
      </div>
      <form onSubmit={confirm}>
        {items.map((item) => (
          <div className="transfer-item" key={item.id} data-testid={`transfer-${item.name}`}>
            <strong>{item.name}</strong>
            <div className="row-2">
              <label>Quantidade<input id={`transfer-quantity-${item.id}`} type="number" min="0" step="any" aria-invalid={invalid[item.id] === "quantity"} value={values[item.id].quantity} onChange={(e) => patch(item.id, "quantity", e.target.value)} /></label>
              <label>Categoria
                <select value={values[item.id].category} onChange={(e) => patch(item.id, "category", e.target.value)}>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel(category)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {newCategoryFor === item.id ? (
              <div className="chip-entry">
                <input aria-label={`Nova categoria para ${item.name}`} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
                <button type="button" onClick={() => createCategory(item.id)}><Plus size={16} /></button>
              </div>
            ) : (
              <button type="button" className="link-button" onClick={() => setNewCategoryFor(item.id)}>Criar categoria personalizada</button>
            )}
            <label>Validade (dias a partir de hoje) *
              <input
                id={`transfer-expiry-${item.id}`}
                data-testid={`transfer-expiry-${item.name}`}
                type="number"
                min="1"
                placeholder="Ex.: 7"
                aria-invalid={invalid[item.id] === "expiresIn"}
                value={values[item.id].expiresIn}
                onChange={(e) => patch(item.id, "expiresIn", e.target.value)}
              />
            </label>
            {invalid[item.id] && (
              <small className="error" role="alert" data-testid={`transfer-error-${item.name}`}>{error}</small>
            )}
          </div>
        ))}
        {error && !Object.keys(invalid).length && <small className="error" role="alert">{error}</small>}
        <div className="form-actions">
          <button className="primary" data-testid="confirm-transfer" type="submit">Confirmar transferência</button>
          <button className="outline" type="button" onClick={onCancel}>Cancelar</button>
        </div>
      </form>
    </div>
  );
}

export function ShoppingList({ go }) {
  const { items, addItem, updateItem, removeItem, toggleItem, removeItems } = useShoppingList();
  const { activeProfile, profiles, switchProfile } = useHousehold();
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [profileOpen, setProfileOpen] = useState(false);
  const checked = useMemo(() => items.filter((item) => item.checked), [items]);
  function navigate(key) {
    go(key === "home" ? "dashboard" : key === "pantry" ? "pantry" : key === "recipes" ? "recipes" : key === "book" ? "recipe-book" : key === "settings" ? "settings" : "future");
  }
  if (creating || editing) {
    return (
      <section className="screen shopping-list">
        <header className="sub-head"><button aria-label="Voltar à lista de compras" onClick={() => { setCreating(false); setEditing(null); }}><ChevronLeft size={20} /></button><strong>{creating ? "Adicionar item" : "Editar item"}</strong></header>
        <ItemForm
          initial={editing || undefined}
          onCancel={() => { setCreating(false); setEditing(null); }}
          onSave={(values) => {
            const result = creating ? addItem(values) : updateItem(editing.id, values);
            if (result.ok) { setCreating(false); setEditing(null); }
            return result;
          }}
        />
      </section>
    );
  }
  return (
    <section className="screen shopping-list">
      <header className="sub-head">
        <button aria-label="Voltar ao painel" onClick={() => go("dashboard")}><ChevronLeft size={20} /></button>
        <div className="pantry-heading"><strong>Lista de compras</strong><small>{items.length} {items.length === 1 ? "item" : "itens"}</small></div>
        <div className="shopping-header-actions">
          <button className="header-profile" data-testid="active-profile" onClick={() => setProfileOpen((open) => !open)}>
            {activeProfile?.name}
          </button>
          <span className="shopping-cart-mark" aria-hidden="true"><ShoppingCart size={20} /></span>
        </div>
      </header>
      {profileOpen && (
        <div className="profile-picker shopping-profile-picker">
          {profiles.map((profile) => (
            <button data-testid={`switch-${profile.name}`} key={profile.id} onClick={() => { switchProfile(profile.id); setProfileOpen(false); }}>
              {profile.name} {profile.id === activeProfile?.id ? "✓" : ""}
            </button>
          ))}
        </div>
      )}
      <div className="shopping-overview">
        <div>
          <span className="eyebrow">Lista partilhada</span>
          <h1>O que falta em casa?</h1>
          <p>Adiciona os produtos que precisas de comprar.</p>
        </div>
        <span className="shopping-count">{checked.length}/{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="shopping-empty" data-testid="shopping-empty">
          <ShoppingCart size={42} />
          <p>A lista de compras está vazia</p>
        </div>
      ) : (
        <div className="shopping-items" data-testid="shopping-list">
          {items.map((item) => (
            <div className={`shopping-item ${item.checked ? "checked" : ""}`} data-testid={`shopping-item-${item.name}`} key={item.id}>
              <label className="shopping-check">
                <input type="checkbox" checked={item.checked} onChange={() => toggleItem(item.id)} />
                <span><strong>{item.name}</strong><small>{item.quantity} {item.unit}</small></span>
              </label>
              <div className="shopping-actions">
                <button aria-label={`Editar ${item.name}`} onClick={() => setEditing(item)}><Edit3 size={16} /></button>
                <button aria-label={`Remover ${item.name}`} onClick={() => removeItem(item.id)}><Trash2 size={16} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      <button className="primary shopping-add" data-testid="add-shopping-item" onClick={() => setCreating(true)}><Plus size={18} /> Adicionar item</button>
      <button className="outline shopping-transfer" data-testid="move-to-pantry" disabled={!checked.length} onClick={() => setTransferring(true)}>Mover para a despensa ({checked.length})</button>
      {transferring && <TransferForm items={checked} onCancel={() => setTransferring(false)} onComplete={(ids) => {
        const names = checked.filter((item) => ids.includes(item.id)).map((item) => item.name);
        removeItems(ids);
        setTransferring(false);
        setNotice(`Movido para a despensa: ${names.join(", ")}.`);
      }} />}
      {notice && (
        <div className="save-recipe-toast" role="status" data-testid="transfer-toast">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}
      <BottomNav current="home" onNavigate={navigate} />
    </section>
  );
}
