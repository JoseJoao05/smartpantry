import React, { useState } from "react";
import { ChevronLeft, Plus, Pencil, Trash2, CheckCircle2 } from "lucide-react";
import { useHousehold } from "../context/HouseholdContext";
import { ProfileForm } from "./ProfileForm";
import { dietLabel } from "../services/profileStorage";
export function Profiles({ go }) {
  const {
    profiles,
    activeProfile,
    createProfile,
    updateProfile,
    deleteProfile,
    switchProfile,
  } = useHousehold();
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  if (creating || editing) {
    return (
      <>
        <header className="sub-head">
          <button
            onClick={() => {
              setCreating(false);
              setEditing(null);
            }}
          >
            <ChevronLeft size={20} />
          </button>
          <strong>{creating ? "Novo perfil" : "Editar perfil"}</strong>
        </header>
        <ProfileForm
          mode={creating ? "create" : "edit"}
          initial={editing || undefined}
          onCancel={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(values) => {
            const result = creating
              ? createProfile(values)
              : updateProfile(editing.id, values);
            if (result.ok) {
              setCreating(false);
              setEditing(null);
            }
            return result;
          }}
        />
      </>
    );
  }
  return (
    <section className="screen management">
      <header className="sub-head">
        <button
          aria-label="Voltar ao painel"
          onClick={() => go("dashboard")}
        >
          <ChevronLeft size={20} />
        </button>
        <strong>Perfis domésticos</strong>
      </header>
      <p className="subtitle">
        Gere as preferências de quem cozinha e come em casa.
      </p>
      <div className="profiles-list">
        {profiles.map((p) => (
          <article className="profile-card" key={p.id}>
            <div>
              <h2>
                {p.name}{" "}
                {activeProfile?.id === p.id && (
                  <CheckCircle2 size={16} color="green" />
                )}
              </h2>
              <small>
                {p.servings} porções · {dietLabel(p.diet)}
              </small>
              {p.allergies?.length > 0 && (
                <small>Alergias: {p.allergies.join(", ")}</small>
              )}
              {p.excluded?.length > 0 && (
                <small>A excluir: {p.excluded.join(", ")}</small>
              )}
            </div>
            <div className="profile-buttons">
              <button
                title="Ativar perfil"
                aria-label={`Ativar ${p.name}`}
                onClick={() => switchProfile(p.id)}
                disabled={activeProfile?.id === p.id}
              >
                Ativar
              </button>
              <button
                aria-label={`Editar ${p.name}`}
                onClick={() => setEditing(p)}
              >
                <Pencil size={17} />
              </button>
              <button
                aria-label={`Eliminar ${p.name}`}
                onClick={() => {
                  if (window.confirm(`Eliminar o perfil ${p.name}?`))
                    deleteProfile(p.id);
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </article>
        ))}
      </div>
      <button className="primary" onClick={() => setCreating(true)}>
        <Plus size={18} /> Adicionar perfil
      </button>
      {profiles.length === 0 && (
        <button className="outline" onClick={() => go("onboarding")}>
          Criar primeiro perfil
        </button>
      )}
    </section>
  );
}
