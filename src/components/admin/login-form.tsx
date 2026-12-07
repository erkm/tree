"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/admin/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, {});
  return (
    <form action={action} className="admin-form">
      <label>
        Passwort
        <input type="password" name="password" autoComplete="current-password" required autoFocus />
      </label>
      {state.error && <p className="admin-error" role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>Anmelden</button>
    </form>
  );
}
