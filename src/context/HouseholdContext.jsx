import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  loadHousehold,
  saveHousehold,
  validateProfile,
  newProfileId,
} from "../services/profileStorage";
import { DATA_IMPORTED_EVENT } from "../services/dataPortability";
const Context = createContext(null);
export function HouseholdProvider({ children }) {
  const [state, setState] = useState(loadHousehold);
  useEffect(() => saveHousehold(state), [state]);
  useEffect(() => {
    const reload = () => setState(loadHousehold());
    window.addEventListener(DATA_IMPORTED_EVENT, reload);
    return () => window.removeEventListener(DATA_IMPORTED_EVENT, reload);
  }, []);
  const activeProfile =
    state.profiles.find((p) => p.id === state.activeProfileId) ?? null;
  function createProfile(values) {
    const errors = validateProfile(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    const profile = {
      ...values,
      name: values.name.trim(),
      servings: Number(values.servings),
      id: newProfileId(),
    };
    setState((old) => ({
      ...old,
      profiles: [...old.profiles, profile],
      activeProfileId: old.activeProfileId ?? profile.id,
    }));
    return { ok: true, profile };
  }
  function updateProfile(id, values) {
    const errors = validateProfile(values);
    if (Object.keys(errors).length) return { ok: false, errors };
    setState((old) => ({
      ...old,
      profiles: old.profiles.map((p) =>
        p.id === id
          ? {
              ...p,
              ...values,
              name: values.name.trim(),
              servings: Number(values.servings),
              id,
            }
          : p,
      ),
    }));
    return { ok: true };
  }
  function deleteProfile(id) {
    setState((old) => {
      const profiles = old.profiles.filter((p) => p.id !== id);
      return {
        profiles,
        activeProfileId:
          old.activeProfileId === id
            ? (profiles[0]?.id ?? null)
            : old.activeProfileId,
      };
    });
  }
  function switchProfile(id) {
    setState((old) =>
      old.profiles.some((p) => p.id === id)
        ? { ...old, activeProfileId: id }
        : old,
    );
  }
  const value = useMemo(
    () => ({
      profiles: state.profiles,
      activeProfile,
      createProfile,
      updateProfile,
      deleteProfile,
      switchProfile,
    }),
    [state],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useHousehold = () => useContext(Context);
