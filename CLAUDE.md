# tree

Block-based CMS: Next.js (App Router), TypeScript, Drizzle ORM, PostgreSQL, pnpm.

## Model

- `pages` form a forest: `parent_id` is null for a root, so there can be several trees.
  A page's URL path is the chain of slugs from its root.
- A page of type `redirect` puts another page into a second position, possibly in
  another tree. It has no meta data or blocks; `redirect_target_id` points at the
  canonical `content` page, and requests for it get a 308 to the canonical path.
  Redirects never chain and redirect pages have no children.
- Content pages have `meta` (JSON) and ordered `blocks`. Each block type has a zod
  schema in `src/cms/blocks.ts` and a component in `src/components/blocks/`.
- Tree rules the database cannot express live in `src/cms/tree.ts` (pure functions);
  go through `src/cms/pages.ts` for writes so they are enforced.

## Commands

```sh
pnpm db:up        # start local PostgreSQL, create role and databases (run once per session)
pnpm db:migrate   # apply migrations from drizzle/
pnpm db:seed      # sample pages, only if the database is empty
pnpm dev          # http://localhost:3000, e.g. /service/wartung
pnpm typecheck
pnpm test         # integration tests run only if DATABASE_URL_TEST is set:
                  # DATABASE_URL_TEST=postgres://tree:tree@localhost:5432/tree_test pnpm test
pnpm db:generate  # after changing src/db/schema.ts
```

`DATABASE_URL` defaults to `postgres://tree:tree@localhost:5432/tree`.
