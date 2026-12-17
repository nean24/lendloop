import { v } from "convex/values";
import { internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { signPayload } from "./hmac";

export const logAutomationAttempt = internalMutation({
  args: {
    loanId: v.id("loans"),
    eventType: v.string(),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("recorded"), v.literal("failed")),
    detail: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationLogs")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    if (existing) return existing._id;

    if (args.status === "sent") {
      await ctx.db.patch(args.loanId, {
        lastAutomationNote: args.detail,
      });
    }

    return await ctx.db.insert("automationLogs", {
      loanId: args.loanId,
      eventType: args.eventType,
      idempotencyKey: args.idempotencyKey,
      status: args.status,
      detail: args.detail,
      createdAt: Date.now(),
    });
  },
});

/**
 * Signs and dispatches minimized loan event payloads to n8n webhook.
 * Never fails silently: logs delivery failures to automationLogs.
 */
export const dispatchLoanEvent = internalAction({
  args: {
    loanId: v.id("loans"),
    eventType: v.string(),
    toolName: v.string(),
    recipientName: v.string(),
    actorName: v.string(),
    status: v.string(),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    const idempotencyKey = `${args.loanId}:${args.eventType}:${args.status}`;

    if (!webhookUrl) {
      await ctx.runMutation(internal.notifications.logAutomationAttempt, {
        loanId: args.loanId,
        eventType: args.eventType,
        idempotencyKey,
        status: "failed",
        detail: "N8N_REQUEST_WEBHOOK_URL not configured",
      });
      return;
    }

    // Data minimization: only fields needed for notification (no emails or internal user IDs)
    const body = JSON.stringify({
      idempotencyKey,
      eventType: args.eventType,
      loanId: args.loanId,
      toolName: args.toolName,
      recipientName: args.recipientName,
      actorName: args.actorName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
    });

    const timestamp = String(Date.now());
    const signature = await signPayload(secret, timestamp, body);

    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-lendloop-timestamp": timestamp,
          "x-lendloop-signature": `sha256=${signature}`,
        },
        body,
      });

      if (!res.ok) {
        throw new Error(`n8n returned HTTP ${res.status}`);
      }

      await ctx.runMutation(internal.notifications.logAutomationAttempt, {
        loanId: args.loanId,
        eventType: args.eventType,
        idempotencyKey,
        status: "sent",
        detail: `Notification sent (${args.eventType})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown webhook error";
      await ctx.runMutation(internal.notifications.logAutomationAttempt, {
        loanId: args.loanId,
        eventType: args.eventType,
        idempotencyKey,
        status: "failed",
        detail: `Webhook failed: ${msg}`,
      });
    }
  },
});
