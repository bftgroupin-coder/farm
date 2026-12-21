import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { deleteExpense } from "@/app/actions/expenses";
import { SubmitButton } from "@/components/action-form";
import { BackToHerd } from "@/components/cow-page";
import { Card, DeleteSummary, ICON_BUTTON, PageSkeleton, PencilIcon, Pill } from "@/components/ui";
import { requireAuthority } from "@/lib/auth";
import { getExpense } from "@/lib/data/expenses";
import { readDb } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { rupees } from "@/lib/format";
import { EXPENSE_SECTION_LABEL } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/expenses/[id]">): Promise<Metadata> {
  const expense = await getExpense((await params).id);
  return { title: expense ? `${expense.description} · Expense` : "Expense" };
}

export default function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-8 sm:px-6 lg:px-10">
      <Suspense fallback={<PageSkeleton />}>
        <ExpenseDetails params={params} />
      </Suspense>
    </main>
  );
}

async function ExpenseDetails({ params }: Pick<PageProps<"/expenses/[id]">, "params">) {
  await requireAuthority();
  await connection();
  const { id } = await params;
  const [expense, db] = await Promise.all([getExpense(id), readDb()]);
  if (!expense) notFound();

  const month = expense.date.slice(0, 7);
  const list = `/expenses?month=${month}`;
  const addedBy = db.users.find((u) => u.id === expense.addedBy)?.name ?? "Former user";
  const billUrl = `/expenses/bill/${expense.id}`;
  const isPhoto = expense.bill?.type.startsWith("image/");
  const long = (iso: string) => formatDate(iso, { day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <BackToHerd href={list} label="Expenses" />

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-muted">
            {long(expense.date)} · {expense.category}
          </span>
          <h1 className="text-3xl font-semibold sm:text-[34px]">{expense.description}</h1>
        </div>
        {expense.salaryPaymentId ? (
          <Link href={`/salary?month=${month}`} className="btn-secondary">
            Change on Staff salary
          </Link>
        ) : (
          <Link href={`${list}&edit=${expense.id}`} aria-label={`Edit ${expense.description}`} title="Edit" className={`${ICON_BUTTON} text-brand`}>
            <PencilIcon />
          </Link>
        )}
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <Card aria-label="Details" className="flex min-w-0 flex-col gap-5 p-6">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted">Amount</span>
            <span className="font-display text-4xl font-semibold tabular-nums">{rupees(expense.amount)}</span>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <Tile label="Date" value={long(expense.date)} />
            <Tile label="Category" value={expense.category} />
            <Tile label="For" value={EXPENSE_SECTION_LABEL[expense.section ?? "farm"]} />
            <Tile label="Added by" value={addedBy} />
            <Tile
              label="Entered on"
              value={expense.addedAt ? new Date(expense.addedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: process.env.FARM_TIMEZONE || undefined }) : "—"}
            />
            <Tile label="Bill" value={expense.bill ? "Attached" : "Pending"} />
          </dl>
          {expense.salaryPaymentId ? (
            <p className="rounded-xl bg-subtle px-4 py-3 text-sm text-muted">This is a salary payment. Change or delete it on the Staff salary page.</p>
          ) : null}
          {expense.goatVaccinationId ? (
            <p className="rounded-xl bg-subtle px-4 py-3 text-sm text-muted">
              The cost of a goat vaccination. <Link href="/goats/vaccination?filter=done">See it on Goat vaccination</Link>.
            </p>
          ) : null}
          {expense.salaryPaymentId ? null : (
            <details className="border-t border-line-soft pt-4 text-sm">
              <DeleteSummary label="Delete this expense" />
              <form action={deleteExpense} className="mt-3 flex flex-col gap-2 rounded-xl border border-line p-4">
                <input type="hidden" name="id" value={expense.id} />
                <input type="hidden" name="returnTo" value={list} />
                <p className="text-[13px] text-muted">
                  Delete “{expense.description}” ({rupees(expense.amount)}){expense.bill ? " and its bill" : ""}? It also comes off Profit &amp; Loss.
                </p>
                <SubmitButton className="btn-danger btn-sm" pendingText="Deleting…">
                  Yes, delete it
                </SubmitButton>
              </form>
            </details>
          )}
        </Card>

        <Card aria-label="Bill" className="flex min-w-0 flex-col gap-4 p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Bill / receipt</h2>
            {expense.bill ? <Pill tone="ok">Attached</Pill> : <Pill tone="warn">Pending</Pill>}
          </div>
          {expense.bill ? (
            <>
              {isPhoto ? (
                <a href={billUrl} target="_blank" rel="noopener" aria-label={`Open the bill for ${expense.description} full size (new tab)`}>
                  {/* The bill is served by our own route (from Cloudinary or disk), so a plain img is right here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={billUrl} alt={`Bill for ${expense.description}`} className="max-h-[70vh] w-full rounded-xl border border-line bg-subtle object-contain" />
                </a>
              ) : (
                <p className="rounded-xl bg-subtle px-4 py-3 text-sm">{expense.bill.name}</p>
              )}
              <a href={billUrl} target="_blank" rel="noopener" className="btn-secondary self-start">
                Open {isPhoto ? "photo" : "PDF"} in a new tab
              </a>
            </>
          ) : (
            <p className="text-sm text-muted">
              No bill yet.{" "}
              {expense.salaryPaymentId ? null : (
                <Link href={`${list}&edit=${expense.id}`}>Attach one with Edit</Link>
              )}
            </p>
          )}
        </Card>
      </div>
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-subtle p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
