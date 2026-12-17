import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { verifySignedRequest } from "./hmac";

const http = httpRouter();

/**
 * GET /api/overdue-loans
 * Called daily by n8n Overdue Reminders workflow.
 * Verifies HMAC-SHA256 signature over `${timestamp}.GET:/api/overdue-loans`.
 */
http.route({
  path: "/api/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
    const check = await verifySignedRequest(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      "GET:/api/overdue-loans"
    );

    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.reason }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const loans = await ctx.runQuery(internal.loans.getOverdueLoansInternal, {
      todayIso,
    });

    return new Response(JSON.stringify({ todayIso, loans }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

/**
 * POST /api/reminder-status
 * Idempotent write-back from n8n after sending an overdue reminder.
 * Verifies HMAC-SHA256 signature over raw JSON body.
 */
http.route({
  path: "/api/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const secret = process.env.N8N_WEBHOOK_SECRET ?? "";

    const check = await verifySignedRequest(
      secret,
      request.headers.get("x-lendloop-timestamp"),
      request.headers.get("x-lendloop-signature"),
      rawBody
    );

    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.reason }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let parsed: { loanId?: string; idempotencyKey?: string; note?: string };
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!parsed.loanId || !parsed.idempotencyKey) {
      return new Response(
        JSON.stringify({ error: "loanId and idempotencyKey are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const result = await ctx.runMutation(internal.loans.recordReminderStatusInternal, {
      loanId: parsed.loanId as Id<"loans">,
      idempotencyKey: parsed.idempotencyKey,
      note: parsed.note ?? "Overdue reminder sent",
    });

    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
