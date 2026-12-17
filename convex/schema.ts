import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const toolCategoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other")
);

export const toolConditionValidator = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair")
);

export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned")
);

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    name: v.string(),
    email: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trustedLender: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_clerkId", ["clerkId"])
    .index("by_email", ["email"]),

  tools: defineTable({
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
    ownerId: v.id("users"),
    ownerName: v.string(),
    isAvailable: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_category", ["category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(),
    lenderId: v.id("users"),
    lenderName: v.string(),
    borrowerId: v.id("users"),
    borrowerName: v.string(),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(),   // YYYY-MM-DD
    status: loanStatusValidator,
    lastReminderAt: v.optional(v.number()),
    lastAutomationNote: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_toolId", ["toolId"])
    .index("by_lenderId", ["lenderId"])
    .index("by_borrowerId", ["borrowerId"])
    .index("by_status", ["status"]),

  automationLogs: defineTable({
    loanId: v.id("loans"),
    eventType: v.string(),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("recorded"), v.literal("failed")),
    detail: v.string(),
    createdAt: v.number(),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_loanId", ["loanId"]),
});
