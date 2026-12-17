"use client";

export const dynamic = "force-dynamic";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { UserButton, useUser } from "@clerk/nextjs";
import {
  Wrench,
  Plus,
  Check,
  X,
  RotateCcw,
  Trash2,
  Shield,
  BadgeCheck,
  Clock,
  Pencil,
} from "lucide-react";
import { api } from "@/lib/convexApi";
import {
  CATEGORIES,
  CONDITIONS,
  ToolCategory,
  ToolCondition,
  categoryLabel,
  conditionLabel,
  formatRelativeTime,
} from "@/lib/constants";

type Tab = "browse" | "my_listings" | "my_requests" | "incoming" | "admin";

interface Me {
  _id: string;
  name: string;
  email: string;
  role: "user" | "admin";
  trustedLender: boolean;
}

interface ToolItem {
  _id: string;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
  ownerId: string;
  ownerName: string;
  ownerTrusted?: boolean;
  isAvailable: boolean;
}

interface LoanItem {
  _id: string;
  toolId: string;
  toolName: string;
  lenderName: string;
  borrowerName: string;
  startDate: string;
  endDate: string;
  status: "pending" | "approved" | "declined" | "returned";
  lastReminderAt?: number;
  lastAutomationNote?: string;
}

interface AdminUser {
  _id: string;
  name: string;
  role: "user" | "admin";
  trustedLender: boolean;
}

export default function DashboardPage() {
  const { isSignedIn } = useUser();
  const syncUser = useMutation(api.users.syncCurrentUser);
  const me = useQuery(api.users.getMe) as Me | null | undefined;

  const [synced, setSynced] = useState(false);
  const [tab, setTab] = useState<Tab>("browse");
  const [categoryFilter, setCategoryFilter] = useState<ToolCategory | "all">("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [borrowTarget, setBorrowTarget] = useState<ToolItem | null>(null);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });

  const [editingToolId, setEditingToolId] = useState<string | null>(null);
  const [toolName, setToolName] = useState("");
  const [toolCategory, setToolCategory] = useState<ToolCategory>("power_tools");
  const [toolCondition, setToolCondition] = useState<ToolCondition>("good");
  const [toolDesc, setToolDesc] = useState("");

  useEffect(() => {
    if (isSignedIn && !synced) {
      syncUser()
        .then(() => setSynced(true))
        .catch(() => {});
    }
  }, [isSignedIn, synced, syncUser]);

  const allTools = useQuery(
    api.tools.listAuthenticatedTools,
    me ? (categoryFilter === "all" ? {} : { category: categoryFilter }) : "skip"
  ) as ToolItem[] | undefined;

  const myTools = useQuery(api.tools.listMyTools, me ? {} : "skip") as ToolItem[] | undefined;
  const myRequests = useQuery(api.loans.listMyRequests, me ? {} : "skip") as LoanItem[] | undefined;
  const incomingRequests = useQuery(
    api.loans.listIncomingRequests,
    me ? {} : "skip"
  ) as LoanItem[] | undefined;

  const adminLoans = useQuery(
    api.loans.listAllLoansAdmin,
    me?.role === "admin" ? {} : "skip"
  ) as LoanItem[] | undefined;
  const adminUsers = useQuery(
    api.users.listAllUsersAdmin,
    me?.role === "admin" ? {} : "skip"
  ) as AdminUser[] | undefined;

  const createTool = useMutation(api.tools.createTool);
  const updateTool = useMutation(api.tools.updateTool);
  const deleteTool = useMutation(api.tools.deleteTool);
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const respondToRequest = useMutation(api.loans.respondToRequest);
  const markReturned = useMutation(api.loans.markReturned);
  const setTrustedLender = useMutation(api.users.setTrustedLender);

  function notify(msg: string) {
    setErrorMsg(null);
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  }

  function fail(err: unknown) {
    setStatusMsg(null);
    setErrorMsg(err instanceof Error ? err.message : "Could not complete that action.");
  }

  async function handleSaveTool(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editingToolId) {
        await updateTool({
          toolId: editingToolId,
          name: toolName,
          category: toolCategory,
          condition: toolCondition,
          description: toolDesc,
        });
        notify("Changes saved");
      } else {
        await createTool({
          name: toolName,
          category: toolCategory,
          condition: toolCondition,
          description: toolDesc,
        });
        notify("Listing published");
      }
      setEditingToolId(null);
      setToolName("");
      setToolDesc("");
    } catch (err) {
      fail(err);
    }
  }

  function startEdit(t: ToolItem) {
    setEditingToolId(t._id);
    setToolName(t.name);
    setToolCategory(t.category);
    setToolCondition(t.condition);
    setToolDesc(t.description);
    setTab("my_listings");
  }

  async function handleBorrowSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!borrowTarget) return;
    try {
      await requestBorrow({
        toolId: borrowTarget._id,
        startDate,
        endDate,
      });
      setBorrowTarget(null);
      notify("Borrow request sent");
    } catch (err) {
      fail(err);
    }
  }

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "browse", label: "All tools", count: allTools?.length },
    { id: "my_listings", label: "My listings", count: myTools?.length },
    { id: "my_requests", label: "My requests", count: myRequests?.length },
    { id: "incoming", label: "Incoming requests", count: incomingRequests?.length },
    ...(me?.role === "admin"
      ? [{ id: "admin" as Tab, label: "Admin", count: adminLoans?.length }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#f5f6f7] text-[#14171a]">
      <header className="border-b border-[#e2e5e9] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0f52ba] text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <span className="text-lg font-bold tracking-tight">LendLoop</span>
          </Link>

          <div className="flex items-center gap-3">
            {me && (
              <div className="hidden items-center gap-2 sm:flex">
                <span className="text-sm font-medium text-[#14171a]">{me.name}</span>
                {me.role === "admin" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-[#0f52ba]">
                    <Shield className="h-3 w-3" /> Admin
                  </span>
                )}
                {me.trustedLender && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-green-50 px-2 py-0.5 text-xs font-medium text-green-800">
                    <BadgeCheck className="h-3 w-3" /> Trusted Lender
                  </span>
                )}
              </div>
            )}
            <UserButton />
          </div>
        </div>

        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-6">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`border-b-2 px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? "border-[#0f52ba] text-[#0f52ba]"
                    : "border-transparent text-[#525866] hover:text-[#14171a]"
                }`}
              >
                {t.label}
                {typeof t.count === "number" && (
                  <span className="ml-1.5 text-xs tabular-nums text-[#8a919e]">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {errorMsg && (
          <div className="mb-6 flex items-center justify-between rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {statusMsg && (
          <div className="mb-6 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
            {statusMsg}
          </div>
        )}

        {/* BROWSE TOOLS */}
        {tab === "browse" && (
          <section>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">All tools</h1>
                <p className="mt-0.5 text-sm text-[#525866]">
                  Filter by category and request borrow dates from neighbors.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setCategoryFilter("all")}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    categoryFilter === "all"
                      ? "border-[#0f52ba] bg-[#0f52ba] text-white"
                      : "border-[#e2e5e9] bg-white text-[#525866] hover:border-[#b8bec8]"
                  }`}
                >
                  All
                </button>
                {CATEGORIES.map((c) => (
                  <button
                    key={c.value}
                    onClick={() => setCategoryFilter(c.value)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      categoryFilter === c.value
                        ? "border-[#0f52ba] bg-[#0f52ba] text-white"
                        : "border-[#e2e5e9] bg-white text-[#525866] hover:border-[#b8bec8]"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {!allTools ? (
              <div className="rounded-lg border border-[#e2e5e9] bg-white p-10 text-center text-sm text-[#525866]">
                Loading tools...
              </div>
            ) : allTools.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#cfd4dc] bg-white p-10 text-center text-sm text-[#525866]">
                No tools found in this category.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {allTools.map((tool) => {
                  const isMine = me?._id === tool.ownerId;
                  return (
                    <div
                      key={tool._id}
                      className="flex flex-col justify-between rounded-lg border border-[#e2e5e9] bg-white p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded-md bg-[#f5f6f7] px-2 py-0.5 text-xs font-medium text-[#525866]">
                            {categoryLabel(tool.category)}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              tool.isAvailable
                                ? "bg-green-50 text-green-800"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {tool.isAvailable ? "Available" : "On loan"}
                          </span>
                        </div>

                        <h3 className="mt-3 text-base font-semibold text-[#14171a]">
                          {tool.name}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-[#525866]">
                          {tool.description}
                        </p>
                      </div>

                      <div className="mt-5 border-t border-[#f0f2f5] pt-3">
                        <div className="flex items-center justify-between text-xs text-[#525866]">
                          <span>Condition: {conditionLabel(tool.condition)}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-[#14171a]">
                            {tool.ownerName}
                            {tool.ownerTrusted && (
                              <BadgeCheck
                                className="h-3.5 w-3.5 text-[#0f52ba]"
                                aria-label="Trusted Lender"
                              />
                            )}
                          </span>
                        </div>

                        {!isMine && tool.isAvailable && (
                          <button
                            onClick={() => setBorrowTarget(tool)}
                            className="mt-3 w-full rounded-md bg-[#0f52ba] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0c4196] cursor-pointer"
                          >
                            Request to borrow
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* MY LISTINGS */}
        {tab === "my_listings" && (
          <section className="grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleSaveTool}
              className="h-fit rounded-lg border border-[#e2e5e9] bg-white p-6 lg:col-span-5"
            >
              <h2 className="text-lg font-semibold">
                {editingToolId ? "Edit listing" : "List a new tool"}
              </h2>
              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#525866]">
                    Tool name
                  </label>
                  <input
                    required
                    value={toolName}
                    onChange={(e) => setToolName(e.target.value)}
                    placeholder="DeWalt 20V cordless drill"
                    className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm focus:border-[#0f52ba] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#525866]">
                      Category
                    </label>
                    <select
                      value={toolCategory}
                      onChange={(e) => setToolCategory(e.target.value as ToolCategory)}
                      className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm focus:border-[#0f52ba] focus:outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#525866]">
                      Condition
                    </label>
                    <select
                      value={toolCondition}
                      onChange={(e) => setToolCondition(e.target.value as ToolCondition)}
                      className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm focus:border-[#0f52ba] focus:outline-none"
                    >
                      {CONDITIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#525866]">
                    Short description
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={toolDesc}
                    onChange={(e) => setToolDesc(e.target.value)}
                    placeholder="Includes two batteries, charger, and basic bits."
                    className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm focus:border-[#0f52ba] focus:outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#0f52ba] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0c4196] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {editingToolId ? "Save changes" : "Publish listing"}
                  </button>
                  {editingToolId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingToolId(null);
                        setToolName("");
                        setToolDesc("");
                      }}
                      className="rounded-md border border-[#d0d5dd] px-3 py-2 text-sm text-[#525866] hover:border-[#14171a] cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="space-y-3 lg:col-span-7">
              <h2 className="text-lg font-semibold">Your listings</h2>
              {!myTools ? (
                <p className="text-sm text-[#525866]">Loading...</p>
              ) : myTools.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#cfd4dc] bg-white p-8 text-center text-sm text-[#525866]">
                  You haven&apos;t listed any tools yet. Add one using the form.
                </div>
              ) : (
                myTools.map((tool) => (
                  <div
                    key={tool._id}
                    className="flex items-start justify-between gap-4 rounded-lg border border-[#e2e5e9] bg-white p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-[#14171a]">{tool.name}</h3>
                        <span className="rounded-md bg-[#f5f6f7] px-2 py-0.5 text-xs text-[#525866]">
                          {categoryLabel(tool.category)}
                        </span>
                        <span className="text-xs text-[#525866]">
                          {conditionLabel(tool.condition)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[#525866]">{tool.description}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        onClick={() => startEdit(tool)}
                        className="rounded-md border border-[#e2e5e9] p-2 text-[#525866] hover:border-[#14171a] hover:text-[#14171a] cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await deleteTool({ toolId: tool._id });
                            notify("Listing removed");
                          } catch (err) {
                            fail(err);
                          }
                        }}
                        className="rounded-md border border-[#e2e5e9] p-2 text-red-700 hover:border-red-300 hover:bg-red-50 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* MY REQUESTS */}
        {tab === "my_requests" && (
          <section className="space-y-3">
            <h1 className="text-2xl font-bold tracking-tight">My requests</h1>
            {!myRequests ? (
              <p className="text-sm text-[#525866]">Loading...</p>
            ) : myRequests.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#cfd4dc] bg-white p-8 text-center text-sm text-[#525866]">
                No borrow requests yet.
              </div>
            ) : (
              myRequests.map((loan) => (
                <LoanRow key={loan._id} loan={loan} perspective="borrower" />
              ))
            )}
          </section>
        )}

        {/* INCOMING REQUESTS */}
        {tab === "incoming" && (
          <section className="space-y-3">
            <h1 className="text-2xl font-bold tracking-tight">Incoming requests</h1>
            {!incomingRequests ? (
              <p className="text-sm text-[#525866]">Loading...</p>
            ) : incomingRequests.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#cfd4dc] bg-white p-8 text-center text-sm text-[#525866]">
                No incoming requests on your tools.
              </div>
            ) : (
              incomingRequests.map((loan) => (
                <LoanRow
                  key={loan._id}
                  loan={loan}
                  perspective="lender"
                  onApprove={async () => {
                    try {
                      await respondToRequest({ loanId: loan._id, decision: "approved" });
                      notify("Request approved");
                    } catch (err) {
                      fail(err);
                    }
                  }}
                  onDecline={async () => {
                    try {
                      await respondToRequest({ loanId: loan._id, decision: "declined" });
                      notify("Request declined");
                    } catch (err) {
                      fail(err);
                    }
                  }}
                  onReturn={async () => {
                    try {
                      await markReturned({ loanId: loan._id });
                      notify("Marked as returned");
                    } catch (err) {
                      fail(err);
                    }
                  }}
                />
              ))
            )}
          </section>
        )}

        {/* ADMIN PANEL */}
        {tab === "admin" && me?.role === "admin" && (
          <section className="space-y-8">
            <div>
              <h2 className="text-lg font-semibold">Neighbors and Trusted Lender status</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {adminUsers?.map((u) => (
                  <div
                    key={u._id}
                    className="flex items-center justify-between rounded-lg border border-[#e2e5e9] bg-white p-4"
                  >
                    <div>
                      <p className="font-medium text-[#14171a]">{u.name}</p>
                      <p className="text-xs text-[#525866]">Role: {u.role}</p>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          await setTrustedLender({
                            userId: u._id,
                            trusted: !u.trustedLender,
                          });
                          notify(
                            !u.trustedLender
                              ? `${u.name} marked as Trusted Lender`
                              : `Removed Trusted Lender from ${u.name}`
                          );
                        } catch (err) {
                          fail(err);
                        }
                      }}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        u.trustedLender
                          ? "border-green-200 bg-green-50 text-green-800"
                          : "border-[#d0d5dd] bg-white text-[#525866] hover:border-[#14171a]"
                      }`}
                    >
                      {u.trustedLender ? "Trusted Lender" : "Mark trusted"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-lg font-semibold">Remove any listing</h2>
              <div className="mt-3 space-y-2">
                {allTools?.map((t) => (
                  <div
                    key={t._id}
                    className="flex items-center justify-between rounded-lg border border-[#e2e5e9] bg-white px-4 py-3"
                  >
                    <div>
                      <span className="font-medium text-[#14171a]">{t.name}</span>
                      <span className="ml-2 text-xs text-[#525866]">
                        by {t.ownerName} ({categoryLabel(t.category)})
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          await deleteTool({ toolId: t._id });
                          notify(`Removed ${t.name}`);
                        } catch (err) {
                          fail(err);
                        }
                      }}
                      className="rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-lg font-semibold">All loans</h2>
              <div className="mt-3 space-y-2">
                {adminLoans?.map((loan) => (
                  <LoanRow key={loan._id} loan={loan} perspective="admin" />
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* BORROW MODAL */}
      {borrowTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleBorrowSubmit}
            className="w-full max-w-md rounded-lg border border-[#e2e5e9] bg-white p-6 shadow-lg"
          >
            <h3 className="text-lg font-semibold">
              Request {borrowTarget.name}
            </h3>
            <p className="mt-1 text-xs text-[#525866]">
              Owner: {borrowTarget.ownerName}, {conditionLabel(borrowTarget.condition)} condition
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#525866]">
                  Start date
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866]">
                  Return date
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#d0d5dd] bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBorrowTarget(null)}
                className="rounded-md border border-[#d0d5dd] px-4 py-2 text-sm text-[#525866] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#0f52ba] px-4 py-2 text-sm font-medium text-white hover:bg-[#0c4196] cursor-pointer"
              >
                Send request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function LoanRow({
  loan,
  perspective,
  onApprove,
  onDecline,
  onReturn,
}: {
  loan: LoanItem;
  perspective: "borrower" | "lender" | "admin";
  onApprove?: () => void;
  onDecline?: () => void;
  onReturn?: () => void;
}) {
  const reminderAgo = formatRelativeTime(loan.lastReminderAt);

  return (
    <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#e2e5e9] bg-white p-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-[#14171a]">{loan.toolName}</h3>
          <span className="rounded-md bg-[#f5f6f7] px-2 py-0.5 text-xs font-medium capitalize text-[#525866]">
            {loan.status}
          </span>
          {(reminderAgo || loan.lastAutomationNote) && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
              <Clock className="h-3 w-3" />
              {reminderAgo
                ? `Reminder sent ${reminderAgo}`
                : loan.lastAutomationNote}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-[#525866]">
          {perspective === "borrower" && `Lender: ${loan.lenderName}, `}
          {perspective === "lender" && `Borrower: ${loan.borrowerName}, `}
          {perspective === "admin" &&
            `${loan.lenderName} to ${loan.borrowerName}, `}
          <span className="tabular-nums">
            {loan.startDate} to {loan.endDate}
          </span>
        </p>
      </div>

      {perspective === "lender" && (
        <div className="flex shrink-0 gap-2">
          {loan.status === "pending" && (
            <>
              <button
                onClick={onApprove}
                className="inline-flex items-center gap-1 rounded-md bg-green-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-800 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                onClick={onDecline}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" /> Decline
              </button>
            </>
          )}
          {loan.status === "approved" && (
            <button
              onClick={onReturn}
              className="inline-flex items-center gap-1 rounded-md bg-[#0f52ba] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c4196] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Mark returned
            </button>
          )}
        </div>
      )}
    </div>
  );
}
