// Versioned local storage: other sprints can add independent repositories.
const KEY = "smartpantry:v1:household";
const empty = () => ({ profiles: [], activeProfileId: null });
export function loadHousehold() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!parsed || !Array.isArray(parsed.profiles)) return empty();
    const profiles = parsed.profiles.filter(
      (p) => p && typeof p.id === "string" && typeof p.name === "string",
    );
    const activeProfileId = profiles.some(
      (p) => p.id === parsed.activeProfileId,
    )
      ? parsed.activeProfileId
      : (profiles[0]?.id ?? null);
    return { profiles, activeProfileId };
  } catch {
    return empty();
  }
}
export function saveHousehold(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    // Quota cheia ou armazenamento bloqueado (ex.: modo privado): a app continua em memória.
    console.warn("SmartPantry: não foi possível guardar em localStorage", err);
  }
}
export function validateProfile(profile) {
  const errors = {};
  if (!profile.name?.trim()) errors.name = "O nome do perfil é obrigatório.";
  if (
    !Number.isInteger(Number(profile.servings)) ||
    Number(profile.servings) < 1 ||
    Number(profile.servings) > 30
  )
    errors.servings = "Indica entre 1 e 30 porções.";
  return errors;
}
export function newProfileId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `profile-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
// Nomes mostrados ao utilizador; o valor guardado mantém-se (ex.: "Vegetarian").
const DIET_LABELS = { Vegetarian: "Vegetariana", Vegan: "Vegana" };
export const dietLabel = (diet) => DIET_LABELS[diet] || diet;

export const STORAGE_KEY = KEY;
