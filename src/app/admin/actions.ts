"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { de } from "zod/locales";
import { requireAdmin, signIn, signOut } from "@/admin/auth";
import { blockLabels, isBlockType, parseBlock } from "@/cms/blocks";
import {
  createFolder,
  deleteFile,
  deleteFolder,
  listMedia,
  MediaError,
  presignUpload,
  registerUpload,
  renameFolder,
  storage,
  updateFile,
  type MediaFile,
  type MediaListing,
} from "@/cms/media";
import {
  createPage,
  deletePage,
  getPage,
  reorderSiblings,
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
    pathOverride: text(form, "pathOverride"),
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

export async function reorderSiblingsAction(parentId: string | null, orderedIds: string[]): Promise<FormState> {
  await requireAdmin();
  try {
    await reorderSiblings(parentId, orderedIds);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/", "layout");
  return { saved: true };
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

/** Result of a media action: the data, or a message for the editor. */
export type MediaResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function media<T>(run: () => Promise<T>): Promise<MediaResult<T>> {
  await requireAdmin();
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof MediaError) return { ok: false, error: error.message };
    throw error;
  }
}

const done = (work: Promise<unknown>): Promise<null> => work.then(() => null);

export async function listMediaAction(
  folderId: string | null,
): Promise<MediaResult<MediaListing & { configured: boolean }>> {
  return media(async () => ({ ...(await listMedia(folderId)), configured: storage() !== null }));
}

export async function createFolderAction(parentId: string | null, name: string): Promise<MediaResult<null>> {
  return media(() => done(createFolder(parentId, name)));
}

export async function renameFolderAction(id: string, name: string): Promise<MediaResult<null>> {
  return media(() => done(renameFolder(id, name)));
}

export async function deleteFolderAction(id: string): Promise<MediaResult<null>> {
  return media(() => done(deleteFolder(id)));
}

export async function presignUploadAction(input: {
  name: string;
  contentType: string;
  size: number;
}): Promise<MediaResult<{ key: string; url: string }>> {
  return media(() => presignUpload(input));
}

export async function registerUploadAction(input: {
  folderId: string | null;
  key: string;
  name: string;
  width?: number | null;
  height?: number | null;
}): Promise<MediaResult<MediaFile>> {
  return media(() => registerUpload(input));
}

export async function updateFileAction(
  id: string,
  input: { name: string; alt: string; folderId: string | null },
): Promise<MediaResult<null>> {
  return media(() => done(updateFile(id, input)));
}

export async function deleteFileAction(id: string): Promise<MediaResult<null>> {
  return media(() => done(deleteFile(id)));
}
