/**
 * Media library: folders and file records live in the database, the files
 * themselves in an S3-compatible bucket. Browsers upload straight to the
 * bucket with a presigned URL; the server never sees the bytes.
 */
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { asc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Db } from "@/db";
import { MAX_UPLOAD_BYTES, UPLOAD_TYPES } from "./media-types";
import { blocks, mediaFiles, mediaFolders, pages, type MediaFileRow, type MediaFolderRow } from "@/db/schema";

/** A problem with a message that can be shown to editors. */
export class MediaError extends Error {}

const UPLOAD_URL_SECONDS = 300;

type Storage = { client: S3Client; bucket: string; publicUrl: string };
let cached: { fingerprint: string; storage: Storage } | undefined;

/** The bucket from the S3_* variables (see .env.example), or null if they are incomplete. */
export function storage(): Storage | null {
  const env = process.env;
  const { S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_URL } = env;
  if (!S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !S3_PUBLIC_URL) return null;
  const fingerprint = JSON.stringify([
    S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_URL,
    env.S3_ENDPOINT, env.S3_REGION, env.S3_FORCE_PATH_STYLE,
  ]);
  if (cached?.fingerprint !== fingerprint) {
    const client = new S3Client({
      region: env.S3_REGION || "us-east-1",
      endpoint: env.S3_ENDPOINT || undefined,
      // Most S3-compatible services want path-style URLs; AWS itself does not.
      forcePathStyle: env.S3_FORCE_PATH_STYLE ? env.S3_FORCE_PATH_STYLE === "true" : Boolean(env.S3_ENDPOINT),
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
      // The default checksum headers break presigned uploads on several S3-compatible services.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
    cached = { fingerprint, storage: { client, bucket: S3_BUCKET, publicUrl: S3_PUBLIC_URL.replace(/\/+$/, "") } };
  }
  return cached.storage;
}

function requireStorage(): Storage {
  const configured = storage();
  if (!configured) throw new MediaError("Der Medienspeicher ist nicht konfiguriert.");
  return configured;
}

export type MediaFile = MediaFileRow & { url: string };
export type MediaFolderOption = { id: string; label: string };
export type MediaListing = {
  /** From the top-level folder down to the current one; empty at the top level. */
  breadcrumb: { id: string; name: string }[];
  folders: MediaFolderRow[];
  files: MediaFile[];
  /** Every folder with its full path, for moving files. */
  allFolders: MediaFolderOption[];
};

function withUrl(file: MediaFileRow): MediaFile {
  return { ...file, url: `${storage()?.publicUrl ?? ""}/${file.key}` };
}

const isUuid = (value: string) => z.uuid().safeParse(value).success;

function folderName(raw: string): string {
  const name = raw.trim();
  if (name === "" || name.length > 100 || /[/\\]/.test(name)) {
    throw new MediaError("Ein Ordnername braucht 1 bis 100 Zeichen und darf keinen Schrägstrich enthalten.");
  }
  return name;
}

function fileName(raw: string): string {
  const name = raw.trim();
  if (name === "" || name.length > 200) throw new MediaError("Ein Dateiname braucht 1 bis 200 Zeichen.");
  return name;
}

function isUniqueViolation(error: unknown): boolean {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === "23505") return true;
  }
  return false;
}

async function requireFolder(id: string | null, database: Db): Promise<void> {
  if (id === null) return;
  const found = isUuid(id) && (await database.select().from(mediaFolders).where(eq(mediaFolders.id, id))).length > 0;
  if (!found) throw new MediaError("Der Ordner existiert nicht mehr.");
}

export async function listMedia(folderId: string | null, database: Db = db): Promise<MediaListing> {
  await requireFolder(folderId, database);
  const all = await database.select().from(mediaFolders);
  const index = new Map(all.map((f) => [f.id, f]));
  const chain = (id: string | null) => {
    const result: MediaFolderRow[] = [];
    for (let f = id === null ? undefined : index.get(id); f; f = f.parentId === null ? undefined : index.get(f.parentId)) {
      result.unshift(f);
    }
    return result;
  };
  const files = await database
    .select()
    .from(mediaFiles)
    .where(folderId === null ? isNull(mediaFiles.folderId) : eq(mediaFiles.folderId, folderId))
    .orderBy(asc(mediaFiles.name));
  return {
    breadcrumb: chain(folderId).map(({ id, name }) => ({ id, name })),
    folders: all.filter((f) => f.parentId === folderId).sort((a, b) => a.name.localeCompare(b.name)),
    files: files.map(withUrl),
    allFolders: all
      .map((f) => ({ id: f.id, label: chain(f.id).map((c) => c.name).join(" / ") }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export async function createFolder(parentId: string | null, name: string, database: Db = db): Promise<MediaFolderRow> {
  await requireFolder(parentId, database);
  try {
    const [row] = await database.insert(mediaFolders).values({ parentId, name: folderName(name) }).returning();
    return row!;
  } catch (error) {
    if (isUniqueViolation(error)) throw new MediaError("Hier gibt es schon einen Ordner mit diesem Namen.");
    throw error;
  }
}

export async function renameFolder(id: string, name: string, database: Db = db): Promise<void> {
  await requireFolder(id, database);
  try {
    await database.update(mediaFolders).set({ name: folderName(name) }).where(eq(mediaFolders.id, id));
  } catch (error) {
    if (isUniqueViolation(error)) throw new MediaError("Hier gibt es schon einen Ordner mit diesem Namen.");
    throw error;
  }
}

/** Deletes an empty folder. */
export async function deleteFolder(id: string, database: Db = db): Promise<void> {
  await requireFolder(id, database);
  const [child] = await database.select().from(mediaFolders).where(eq(mediaFolders.parentId, id)).limit(1);
  const [file] = await database.select().from(mediaFiles).where(eq(mediaFiles.folderId, id)).limit(1);
  if (child || file) throw new MediaError("Der Ordner ist nicht leer.");
  await database.delete(mediaFolders).where(eq(mediaFolders.id, id));
}

/**
 * Step 1 of an upload: a URL the browser can PUT the file to, valid for a few
 * minutes. The Content-Type is part of the signature.
 */
export async function presignUpload(input: { name: string; contentType: string; size: number }): Promise<{
  key: string;
  url: string;
}> {
  const { client, bucket } = requireStorage();
  if (!UPLOAD_TYPES.includes(input.contentType)) {
    throw new MediaError(`„${input.name}“: Dieser Dateityp kann nicht hochgeladen werden (erlaubt sind Bilder und PDF).`);
  }
  if (!(input.size > 0 && input.size <= MAX_UPLOAD_BYTES)) {
    throw new MediaError(`„${input.name}“ ist größer als ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  }
  // The key is never shown; a random prefix keeps names from colliding.
  const safe = fileName(input.name).normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "") || "datei";
  const key = `${crypto.randomUUID()}/${safe.slice(-100)}`;
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: input.contentType }),
    { expiresIn: UPLOAD_URL_SECONDS, signableHeaders: new Set(["content-type"]) },
  );
  return { key, url };
}

const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/;

/**
 * Step 2 of an upload: records the file after the browser stored it. Size and
 * type are read from the bucket, not taken from the browser.
 */
export async function registerUpload(
  input: { folderId: string | null; key: string; name: string; width?: number | null; height?: number | null },
  database: Db = db,
): Promise<MediaFile> {
  const { client, bucket } = requireStorage();
  if (!KEY.test(input.key)) throw new MediaError("Ungültiger Upload.");
  await requireFolder(input.folderId, database);

  let head;
  try {
    head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: input.key }));
  } catch {
    throw new MediaError(`„${input.name}“ ist nicht im Speicher angekommen.`);
  }
  const size = head.ContentLength ?? 0;
  const contentType = head.ContentType ?? "";
  if (size > MAX_UPLOAD_BYTES || !UPLOAD_TYPES.includes(contentType)) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: input.key }));
    throw new MediaError(`„${input.name}“ ist zu groß oder hat einen nicht erlaubten Dateityp.`);
  }
  const dimension = (n: number | null | undefined) =>
    typeof n === "number" && Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
  const [row] = await database
    .insert(mediaFiles)
    .values({
      folderId: input.folderId,
      key: input.key,
      name: fileName(input.name),
      contentType,
      size,
      width: dimension(input.width),
      height: dimension(input.height),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new MediaError("Diese Datei ist schon in der Mediathek.");
  return withUrl(row);
}

/** Renames a file, sets its alternative text or moves it to another folder. */
export async function updateFile(
  id: string,
  input: { name: string; alt: string; folderId: string | null },
  database: Db = db,
): Promise<void> {
  await requireFolder(input.folderId, database);
  const updated = isUuid(id)
    ? await database
        .update(mediaFiles)
        .set({ name: fileName(input.name), alt: input.alt.trim().slice(0, 500), folderId: input.folderId })
        .where(eq(mediaFiles.id, id))
        .returning()
    : [];
  if (updated.length === 0) throw new MediaError("Die Datei existiert nicht mehr.");
}

/** Deletes a file from the library and the bucket, unless a block still uses it. */
export async function deleteFile(id: string, database: Db = db): Promise<void> {
  const { client, bucket } = requireStorage();
  const [file] = isUuid(id) ? await database.select().from(mediaFiles).where(eq(mediaFiles.id, id)) : [];
  if (!file) return;
  // Blocks store the file's URL, which contains its key.
  const users = await database
    .selectDistinct({ title: pages.title })
    .from(blocks)
    .innerJoin(pages, eq(pages.id, blocks.pageId))
    .where(sql`strpos(${blocks.data}::text, ${file.key}) > 0`);
  if (users.length > 0) {
    throw new MediaError(`Die Datei wird noch verwendet auf: ${users.map((u) => `„${u.title}“`).join(", ")}`);
  }
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: file.key }));
  await database.delete(mediaFiles).where(eq(mediaFiles.id, id));
}
