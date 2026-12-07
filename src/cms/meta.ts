import { z } from "zod";

/** Meta data of a content page. Redirect pages have none of their own. */
export const pageMetaSchema = z.object({
  description: z.string().max(300).optional(),
  ogImage: z.string().optional(),
  noindex: z.boolean().optional(),
});

export type PageMeta = z.infer<typeof pageMetaSchema>;
