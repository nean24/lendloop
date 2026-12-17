import { anyApi } from "convex/server";

/**
 * Uses Convex's anyApi proxy so the Next.js app builds cleanly before
 * running `npx convex dev` to generate deployment-specific types.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const api = anyApi as any;
