import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin, requireUser } from "./rbac";

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (tool.ownerId === borrower._id) {
      throw new Error("You cannot borrow your own tool.");
    }
    if (!tool.isAvailable) {
      throw new Error("This tool is currently out on loan.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(args.endDate)) {
      throw new Error("Dates must be formatted as YYYY-MM-DD.");
    }
    if (args.endDate < args.startDate) {
      throw new Error("End date cannot be earlier than start date.");
    }

    const existingPending = await ctx.db
      .query("loans")
      .withIndex("by_toolId", (q) => q.eq("toolId", tool._id))
      .collect();
    if (existingPending.some((l) => l.borrowerId === borrower._id && l.status === "pending")) {
      throw new Error("You already have a pending request for this tool.");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolName: tool.name,
      lenderId: tool.ownerId,
      lenderName: tool.ownerName,
      borrowerId: borrower._id,
      borrowerName: borrower.name,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId,
      eventType: "request_created",
      toolName: tool.name,
      recipientName: tool.ownerName,
      actorName: borrower.name,
      status: "pending",
      startDate: args.startDate,
      endDate: args.endDate,
    });

    return loanId;
  },
});

export const respondToRequest = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new Error("Loan request not found.");
    }
    // RBAC: only the tool owner can approve or decline requests on their own tools
    if (loan.lenderId !== user._id) {
      throw new Error("Forbidden: only the tool owner can respond to this request.");
    }
    if (loan.status !== "pending") {
      throw new Error("Only pending requests can be approved or declined.");
    }

    if (args.decision === "approved") {
      const tool = await ctx.db.get(loan.toolId);
      if (!tool || !tool.isAvailable) {
        throw new Error("Tool is no longer available.");
      }
      await ctx.db.patch(loan.toolId, { isAvailable: false });

      // Auto-decline competing pending requests so borrowers aren't left hanging
      const competing = await ctx.db
        .query("loans")
        .withIndex("by_toolId", (q) => q.eq("toolId", loan.toolId))
        .collect();
      for (const other of competing) {
        if (other._id !== loan._id && other.status === "pending") {
          await ctx.db.patch(other._id, {
            status: "declined",
            updatedAt: Date.now(),
          });
        }
      }
    }

    await ctx.db.patch(loan._id, {
      status: args.decision,
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId: loan._id,
      eventType: `request_${args.decision}`,
      toolName: loan.toolName,
      recipientName: loan.borrowerName,
      actorName: user.name,
      status: args.decision,
      startDate: loan.startDate,
      endDate: loan.endDate,
    });
  },
});

export const markReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new Error("Loan not found.");
    }
    // RBAC: only tool owner (or admin) can mark a loan returned
    if (loan.lenderId !== user._id && user.role !== "admin") {
      throw new Error("Forbidden: only the tool owner can mark this loan returned.");
    }
    if (loan.status !== "approved") {
      throw new Error("Only active approved loans can be marked as returned.");
    }

    await ctx.db.patch(loan._id, {
      status: "returned",
      updatedAt: Date.now(),
    });
    const tool = await ctx.db.get(loan.toolId);
    if (tool) {
      await ctx.db.patch(tool._id, { isAvailable: true });
    }

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanEvent, {
      loanId: loan._id,
      eventType: "loan_returned",
      toolName: loan.toolName,
      recipientName: loan.borrowerName,
      actorName: user.name,
      status: "returned",
      startDate: loan.startDate,
      endDate: loan.endDate,
    });
  },
});

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("loans")
      .withIndex("by_borrowerId", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .collect();
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query("loans")
      .withIndex("by_lenderId", (q) => q.eq("lenderId", user._id))
      .order("desc")
      .collect();
  },
});

export const listAllLoansAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("loans").order("desc").collect();
  },
});

/**
 * Internal query used by HTTP endpoint for daily n8n overdue reminder workflow.
 * Returns minimal fields needed for reminder notifications (no emails/PII).
 */
export const getOverdueLoansInternal = internalQuery({
  args: {
    todayIso: v.string(),
  },
  handler: async (ctx, args) => {
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    return approved
      .filter((l) => l.endDate < args.todayIso)
      .map((l) => ({
        loanId: l._id,
        toolName: l.toolName,
        borrowerName: l.borrowerName,
        endDate: l.endDate,
        lastReminderAt: l.lastReminderAt ?? null,
      }));
  },
});

/**
 * Idempotent write-back from n8n overdue reminder workflow.
 * Uses idempotencyKey to ensure retries never duplicate log entries or overwrite newer state.
 */
export const recordReminderStatusInternal = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const existingLog = await ctx.db
      .query("automationLogs")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();

    if (existingLog) {
      return { deduplicated: true, logId: existingLog._id };
    }

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new Error("Loan not found");
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      lastReminderAt: now,
      lastAutomationNote: args.note,
      updatedAt: now,
    });

    const logId = await ctx.db.insert("automationLogs", {
      loanId: loan._id,
      eventType: "overdue_reminder",
      idempotencyKey: args.idempotencyKey,
      status: "recorded",
      detail: args.note,
      createdAt: now,
    });

    return { deduplicated: false, logId };
  },
});
