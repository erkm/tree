# tree

Block-based CMS: Next.js (App Router), TypeScript, Drizzle ORM, PostgreSQL, pnpm.

## Model

- `pages` form a forest: `parent_id` is null for a root, so there can be several trees.
  A page's URL path is the chain of slugs from its root.
- A page of type `redirect` puts another page into a second position, possibly in
  another tree. It has no meta data or blocks; `redirect_target_id` points at the
  canonical `content` page, and requests for it get a 308 to the canonical path.
  Redirects never chain and redirect pages have no children.
- `path_override` gives a page a custom URL path ("/" makes it the home page);
  its descendants hang below that path. Every page has exactly one path
  (`pagePath` in `src/cms/tree.ts`); writes reject changes that would give two
  pages the same path or one under `/admin`.
- Content pages have `meta` (JSON) and ordered `blocks`. Each block type has a zod
  schema in `src/cms/blocks.ts` and a component in `src/components/blocks/`.
- Tree rules the database cannot express live in `src/cms/tree.ts` (pure functions);
  go through `src/cms/pages.ts` for writes so they are enforced.

## Media library

- Folders (`media_folders`) and file records (`media_files`) live in the database;
  the files are in an S3-compatible bucket under flat random keys, so moving and
  renaming never touches the bucket. Logic in `src/cms/media.ts`, configured by
  the `S3_*` variables in `.env.example`.
- Upload: the browser asks for a presigned PUT URL (`presignUpload`), sends the
  file straight to the bucket, then `registerUpload` checks the stored object and
  records it.
- Blocks store an image as `{ src, alt }` with the file's public URL, not its id.
  Deleting a file is refused while a block's data contains its key.
- No bucket in cloud sessions. To try uploads, run an emulator, e.g.
  `pip install "moto[server]"` in a virtualenv, `moto_server -p 5555`, create a
  bucket with a public-read policy and point the `S3_*` variables at it.

## Admin UI

- `/admin` (German UI): page tree, page form, block editor, media library
  (`/admin/media`). Siblings in the page tree and blocks are reordered by drag
  and drop (`src/components/admin/sortable.tsx`, dnd-kit). Pages in
  `src/app/admin/`, client components in `src/components/admin/`, all writes go
  through the server actions in `src/app/admin/actions.ts`.
- Access is one shared password from `ADMIN_PASSWORD` (`src/admin/auth.ts`). Without
  it the admin is open in development and disabled in production. Every admin page
  and server action must call `requireAdmin()`.
- A new block type also needs an editor and an empty value in
  `src/components/admin/block-editor.tsx` (the compiler enforces it).
- Messages of `PageValidationError` are shown to editors, so they are German.

## Commands

```sh
pnpm db:up        # start local PostgreSQL, create role and databases (run once per session)
pnpm db:migrate   # apply migrations from drizzle/
pnpm db:seed      # sample pages, only if the database is empty
pnpm dev          # http://localhost:3000, e.g. /service/wartung and /admin
pnpm typecheck    # do not use a bare `tsc --noEmit`: its incremental cache can be stale and hide errors
pnpm test         # integration tests run only if DATABASE_URL_TEST is set:
                  # DATABASE_URL_TEST=postgres://tree:tree@localhost:5432/tree_test pnpm test
pnpm db:generate  # after changing src/db/schema.ts
```

`DATABASE_URL` defaults to `postgres://tree:tree@localhost:5432/tree`.
