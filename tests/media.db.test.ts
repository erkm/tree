/**
 * Media library against PostgreSQL (see pages.db.test.ts for DATABASE_URL_TEST).
 * Nothing here talks to a bucket: presigning is a local computation.
 */
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL_TEST;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("media (database)", () => {
  let media: typeof import("@/cms/media");
  let dbm: typeof import("@/db");

  beforeAll(async () => {
    Object.assign(process.env, {
      S3_ENDPOINT: "https://s3.example.com",
      S3_BUCKET: "bucket",
      S3_ACCESS_KEY_ID: "key",
      S3_SECRET_ACCESS_KEY: "secret",
      S3_PUBLIC_URL: "https://media.example.com/",
    });
    dbm = await import("@/db");
    media = await import("@/cms/media");
    await migrate(dbm.db, { migrationsFolder: "drizzle" });
  });
  beforeEach(async () => {
    await dbm.db.execute(sql`truncate media_files, media_folders cascade`);
  });
  afterAll(async () => {
    await dbm.closeDb();
  });

  it("nests folders and lists them with a breadcrumb", async () => {
    const photos = await media.createFolder(null, " Fotos ");
    const team = await media.createFolder(photos.id, "Team");
    await media.createFolder(null, "Dokumente");

    expect((await media.listMedia(null)).folders.map((f) => f.name)).toEqual(["Dokumente", "Fotos"]);
    const listing = await media.listMedia(team.id);
    expect(listing.breadcrumb.map((f) => f.name)).toEqual(["Fotos", "Team"]);
    expect(listing.allFolders.map((f) => f.label)).toEqual(["Dokumente", "Fotos", "Fotos / Team"]);
  });

  it("validates folder names and keeps them unique per level", async () => {
    const photos = await media.createFolder(null, "Fotos");
    await expect(media.createFolder(null, "Fotos")).rejects.toThrow(/schon einen Ordner/);
    await expect(media.createFolder(null, "a/b")).rejects.toThrow(/Ordnername/);
    await expect(media.createFolder(null, "  ")).rejects.toThrow(/Ordnername/);
    await media.createFolder(photos.id, "Fotos");
    await media.renameFolder(photos.id, "Bilder");
    expect((await media.listMedia(null)).folders.map((f) => f.name)).toEqual(["Bilder"]);
  });

  it("deletes only empty folders", async () => {
    const photos = await media.createFolder(null, "Fotos");
    const team = await media.createFolder(photos.id, "Team");
    await expect(media.deleteFolder(photos.id)).rejects.toThrow(/nicht leer/);
    await media.deleteFolder(team.id);
    await media.deleteFolder(photos.id);
    await expect(media.listMedia(photos.id)).rejects.toThrow(/existiert nicht mehr/);
  });

  it("presigns uploads for allowed files only", async () => {
    const { key, url } = await media.presignUpload({ name: "Büro Foto (1).JPG", contentType: "image/jpeg", size: 1000 });
    expect(key).toMatch(/^[0-9a-f-]{36}\/Bu-ro-Foto-1-\.JPG$/);
    const signed = new URL(url);
    expect(signed.origin + signed.pathname).toBe(`https://s3.example.com/bucket/${key}`);
    expect(signed.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(signed.searchParams.get("X-Amz-Expires")).toBe("300");
    // No checksum parameters: several S3-compatible services reject them.
    expect([...signed.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);

    await expect(media.presignUpload({ name: "x.exe", contentType: "application/x-msdownload", size: 1 })).rejects.toThrow(/Dateityp/);
    await expect(media.presignUpload({ name: "x.png", contentType: "image/png", size: 26 * 1024 * 1024 })).rejects.toThrow(/größer/);
    await expect(media.registerUpload({ folderId: null, key: "../etc/passwd", name: "x" })).rejects.toThrow(/Ungültiger Upload/);
  });
});
