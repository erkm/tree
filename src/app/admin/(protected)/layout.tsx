import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { adminMode, requireAdmin } from "@/admin/auth";
import { logoutAction } from "../actions";
import "../admin.css";

export const metadata: Metadata = {
  title: { default: "Verwaltung", template: "%s – Verwaltung" },
  robots: { index: false },
};
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="admin">
      <header className="admin-header">
        <nav className="admin-nav">
          <strong>Verwaltung</strong>
          <Link href="/admin">Seiten</Link>
          <Link href="/admin/media">Medien</Link>
        </nav>
        {adminMode() === "password" && (
          <form action={logoutAction}>
            <button type="submit" className="link">Abmelden</button>
          </form>
        )}
      </header>
      {children}
    </div>
  );
}
