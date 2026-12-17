import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./rbac";
import { toolCategoryValidator, toolConditionValidator } from "./schema";

/**
 * Public read-only listing: strictly minimized to name and category only (no owner details).
 */
export const listPublicTools = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
    }));
  },
});

/**
 * Authenticated listing with availability status, trusted-lender badge, and optional category filter.
 */
export const listAuthenticatedTools = query({
  args: {
    category: v.optional(toolCategoryValidator),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .order("desc")
          .take(100)
      : await ctx.db.query("tools").order("desc").take(100);

    const ownerIds = [...new Set(tools.map((t) => t.ownerId))];
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const trustedMap = new Map(
      owners.filter(Boolean).map((u) => [u!._id, u!.trustedLender])
    );

    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
      condition: t.condition,
      description: t.description,
      ownerId: t.ownerId,
      ownerName: t.ownerName,
      ownerTrusted: trustedMap.get(t.ownerId) ?? false,
      isAvailable: t.isAvailable,
      createdAt: t.createdAt,
    }));
  },
});

export const listMyTools = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("tools")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .collect();
  },
});

export const createTool = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const name = args.name.trim();
    const description = args.description.trim();
    if (!name || name.length > 120) {
      throw new Error("Tool name must be between 1 and 120 characters.");
    }
    if (!description || description.length > 600) {
      throw new Error("Description must be between 1 and 600 characters.");
    }

    return await ctx.db.insert("tools", {
      name,
      category: args.category,
      condition: args.condition,
      description,
      ownerId: user._id,
      ownerName: user.name,
      isAvailable: true,
      createdAt: Date.now(),
    });
  },
});

export const updateTool = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    // RBAC: only owner can edit their own listing
    if (tool.ownerId !== user._id) {
      throw new Error("Forbidden: you can only edit your own listings.");
    }

    await ctx.db.patch(args.toolId, {
      name: args.name.trim(),
      category: args.category,
      condition: args.condition,
      description: args.description.trim(),
    });
  },
});

export const deleteTool = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    // RBAC: admin can remove any listing; user can only delete their own
    if (user.role !== "admin" && tool.ownerId !== user._id) {
      throw new Error("Forbidden: you can only delete your own listings.");
    }
    if (user.role !== "admin") {
      const activeLoans = await ctx.db
        .query("loans")
        .withIndex("by_toolId", (q) => q.eq("toolId", args.toolId))
        .collect();
      if (activeLoans.some((l) => l.status === "approved")) {
        throw new Error("Cannot delete a tool while it is currently out on loan.");
      }
    }

    await ctx.db.delete(args.toolId);
  },
});
