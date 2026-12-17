"use client";

export const dynamic = "force-dynamic";

import Link from "next/link";
import { useQuery } from "convex/react";
import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { Wrench } from "lucide-react";
import { api } from "@/lib/convexApi";
import { categoryLabel } from "@/lib/constants";

interface PublicTool {
  _id: string;
  name: string;
  category: string;
}

export default function HomePage() {
  const { isSignedIn } = useAuth();
  const tools = useQuery(api.tools.listPublicTools) as PublicTool[] | undefined;

  return (
    <div className="min-h-screen bg-[#f5f6f7] text-[#14171a]">
      <header className="border-b border-[#e2e5e9] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0f52ba] text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <span className="text-lg font-bold tracking-tight">LendLoop</span>
          </div>

          <div className="flex items-center gap-3">
            {!isSignedIn ? (
              <SignInButton mode="modal">
                <button className="rounded-md bg-[#0f52ba] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0c4196] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f52ba] cursor-pointer">
                  Sign in to lend or borrow
                </button>
              </SignInButton>
            ) : (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-md bg-[#0f52ba] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0c4196]"
                >
                  Open board
                </Link>
                <UserButton />
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-12">
        <section className="mb-10 flex flex-col justify-between gap-6 border-b border-[#e2e5e9] pb-10 sm:flex-row sm:items-end">
          <div className="max-w-xl">
            <h1 className="text-3xl font-bold tracking-tight text-[#14171a] sm:text-4xl">
              Borrow what you need. Lend what you don&apos;t.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-[#525866]">
              A neighborhood board for sharing power tools, garden gear, kitchen
              equipment, and camping kit. Sign in to view availability and
              request borrow dates.
            </p>
          </div>

          {!isSignedIn && (
            <SignInButton mode="modal">
              <button className="shrink-0 rounded-md bg-[#14171a] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2c3137] cursor-pointer">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-base font-semibold text-[#14171a]">
              Tools in the neighborhood
            </h2>
            <span className="text-xs text-[#525866]">
              {tools ? `${tools.length} listed` : "Loading"}
            </span>
          </div>

          {tools === undefined ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 animate-pulse rounded-lg border border-[#e2e5e9] bg-white p-4"
                />
              ))}
            </div>
          ) : tools.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#cfd4dc] bg-white p-10 text-center">
              <p className="text-sm font-medium text-[#14171a]">
                No tools listed yet
              </p>
              <p className="mt-1 text-sm text-[#525866]">
                Sign in to add the first tool for your neighbors.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => (
                <div
                  key={tool._id}
                  className="flex items-center justify-between rounded-lg border border-[#e2e5e9] bg-white px-4 py-3.5"
                >
                  <span className="font-medium text-[#14171a]">{tool.name}</span>
                  <span className="ml-3 shrink-0 rounded-md bg-[#f5f6f7] px-2.5 py-1 text-xs font-medium text-[#525866]">
                    {categoryLabel(tool.category)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
