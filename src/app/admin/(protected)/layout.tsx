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
        <Link href="/admin"><strong>Verwaltung</strong></Link>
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
