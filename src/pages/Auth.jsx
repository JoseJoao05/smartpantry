import React, { useState } from "react";
import { UserRound, Mail, LockKeyhole, Eye, EyeOff } from "lucide-react";
import { Logo } from "../components/UI";
function Field({
  Icon,
  placeholder,
  type = "text",
  value,
  onChange,
  secret = false,
}) {
  const [show, setShow] = useState(false);
  return (
    <label className="field">
      <Icon size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        type={secret ? (show ? "text" : "password") : type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
      />
      {secret && (
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label="Mostrar palavra-passe"
        >
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      )}
    </label>
  );
}
export function Auth({ mode, go }) {
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState("");
  const signup = mode === "signup";
  function submit(e) {
    e.preventDefault();
    if (signup) {
      if (password.length < 6 || password !== confirm) {
        setError(
          "Verifica a palavra-passe e a confirmação.",
        );
        return;
      } 
      sessionStorage.setItem(
        "smartpantry:demo-session",
        JSON.stringify({ name, email }),
      );
      go("onboarding");
    } else {
      setError(
        "A autenticação real não está disponível nesta versão local. Podes continuar sem conta.",
      );
    }
  }
  return (
    <section className="screen auth">
      <Logo compact />
      <h1>{signup ? "Criar conta" : "Entrar na tua conta"}</h1>
      <form onSubmit={submit}>
        {signup && (
          <Field
            Icon={UserRound}
            placeholder="Nome"
            value={name}
            onChange={setName}
          />
        )}
        <Field
          Icon={Mail}
          placeholder="E-mail"
          type="email"
          value={email}
          onChange={setEmail}
        />
        <Field
          Icon={LockKeyhole}
          placeholder="Palavra-passe"
          secret
          value={password}
          onChange={setPassword}
        />
        {signup && (
          <Field
            Icon={LockKeyhole}
            placeholder="Confirmar palavra-passe"
            secret
            value={confirm}
            onChange={setConfirm}
          />
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit">
          {signup ? "Criar conta" : "Entrar"}
        </button>
      </form>
      <p className="auth-switch">
        {signup ? "Já tens conta?" : "Ainda não tens conta?"}{" "}
        <button onClick={() => go(signup ? "login" : "signup")}>
          {signup ? "Entrar" : "Criar conta"}
        </button>
      </p>
      <button className="textlink" onClick={() => go("onboarding")}>
        Continuar sem conta
      </button>
    </section>
  );
}
