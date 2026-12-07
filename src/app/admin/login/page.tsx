import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminMode, isAdmin } from "@/admin/auth";
import { LoginForm } from "@/components/admin/login-form";
import "../admin.css";

export const metadata: Metadata = { title: "Anmelden", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <main className="admin admin-login">
      <h1>Anmelden</h1>
      {adminMode() === "disabled" ? (
        <p className="admin-error">
          Die Verwaltung ist deaktiviert, weil <code>ADMIN_PASSWORD</code> nicht gesetzt ist.
        </p>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
