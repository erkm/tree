"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/admin/actions";

export function DeleteButton({ action }: { action: (state: FormState) => Promise<FormState> }) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form
      action={run}
      onSubmit={(event) => {
        if (!confirm("Seite wirklich löschen? Das lässt sich nicht rückgängig machen.")) {
          event.preventDefault();
        }
      }}
    >
      {state.error && <p className="admin-error" role="alert">{state.error}</p>}
      <button type="submit" className="danger" disabled={pending}>Löschen</button>
    </form>
  );
}
