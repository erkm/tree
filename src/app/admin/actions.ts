"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { de } from "zod/locales";
import { requireAdmin, signIn, signOut } from "@/admin/auth";
import { blockLabels, isBlockType, parseBlock } from "@/cms/blocks";
import {
  createPage,
  deletePage,
  getPage,
  moveSibling,
  PageValidationError,
  setBlocks,
  updatePage,
  type PageInput,
} from "@/cms/pages";

// Validation messages are shown to editors.
z.config(de());

export type FormState = { error?: string; saved?: boolean };

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function pageInput(form: FormData): PageInput {
  return {
    parentId: text(form, "parentId") || null,
    slug: text(form, "slug"),
    title: text(form, "title"),
    status: text(form, "status") === "published" ? "published" : "draft",
    meta: {
      description: text(form, "description") || undefined,
      ogImage: text(form, "ogImage") || undefined,
      noindex: form.get("noindex") === "on" || undefined,
    },
    redirectTargetId: text(form, "redirectTargetId") || null,
  };
}

function message(error: unknown): string {
  if (error instanceof PageValidationError) return error.message;
  throw error;
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await signIn(text(form, "password")))) return { error: "Das Passwort stimmt nicht." };
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/admin/login");
}

export async function createPageAction(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  let id: string;
  try {
    const type = text(form, "type") === "redirect" ? "redirect" : "content";
    const input = pageInput(form);
    if (type === "content") input.redirectTargetId = null;
    id = (await createPage({ ...input, type })).id;
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/", "layout");
  redirect(`/admin/pages/${id}`);
}

export async function updatePageAction(id: string, _: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  try {
    await updatePage(id, pageInput(form));
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function deletePageAction(id: string, _: FormState): Promise<FormState> {
  await requireAdmin();
  try {
    await deletePage(id);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function moveSiblingAction(id: string, delta: -1 | 1): Promise<void> {
  await requireAdmin();
  await moveSibling(id, delta === -1 ? -1 : 1);
  revalidatePath("/", "layout");
}

export async function saveBlocksAction(
  pageId: string,
  blocks: { type: string; data: unknown }[],
): Promise<FormState> {
  await requireAdmin();
  if ((await getPage(pageId))?.type !== "content") {
    return { error: "Die Seite existiert nicht mehr oder ist keine Inhaltsseite." };
  }
  // Validate one by one to tell the editor which block is wrong.
  for (const [i, block] of blocks.entries()) {
    try {
      parseBlock({ id: String(i), ...block });
    } catch (error) {
      const label = isBlockType(block.type) ? blockLabels[block.type] : block.type;
      const detail =
        error instanceof ZodError
          ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
          : "unbekannter Blocktyp";
      return { error: `Block ${i + 1} (${label}) – ${detail}` };
    }
  }
  await setBlocks(pageId, blocks);
  revalidatePath("/", "layout");
  return { saved: true };
}
