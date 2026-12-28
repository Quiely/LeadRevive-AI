// The company view's rules. Everything comes from the task register, docs/company.json and live figures.
// These are fixed rules, not AI, and anything we can't measure is null rather than a guess.
import type { OwnerDashboard } from "../data/types.ts";
import type { summary } from "./sales.ts";

export const TASK_STATUSES = ["todo", "doing", "review", "drafted", "on hold", "blocked", "done"] as const;
export interface CompanyTask { id: string; title: string; owner: string; status: (typeof TASK_STATUSES)[number] }
export interface Company {
  updated: string;
  goals: { title: string; measure: string; target: number }[];
  ready: { title: string; done: boolean }[];
  decisions: { title: string; why: string; task: string }[];
}
export type Sales = ReturnType<typeof summary>;
export interface Move { title: string; why: string; go?: "dealers" | "sales" }

/** Reads the table in TASKS.md. A row it can't understand is an error, so the register can't quietly drift. */
export function parseTasks(markdown: string): CompanyTask[] {
  return markdown.split(/\r?\n/).filter((line) => /^\| T\d+ \|/.test(line)).map((line) => {
    const [id = "", title = "", owner = "", status = ""] = line.split("|").slice(1).map((cell) => cell.trim());
    if (!(TASK_STATUSES as readonly string[]).includes(status)) throw new Error(`${id} has an unknown status: ${status}`);
    return { id, title: title.replace(/[`*]/g, ""), owner, status: status as CompanyTask["status"] };
  });
}

export function goalProgress(company: Company, sales: Sales | null) {
  const measured: Record<string, number | null> = {
    contacted: sales?.contacted ?? null, demos: sales?.demos ?? null, won: sales?.won ?? null,
    ready: company.ready.filter((item) => item.done).length,
  };
  return company.goals.map((goal) => {
    if (!(goal.measure in measured)) throw new Error("Unknown measure: " + goal.measure);
    return { ...goal, value: measured[goal.measure]! as number | null };
  });
}

/** Most urgent first: customers with a problem, then service risk, then sales, then the owner's decisions. */
export function nextMoves(company: Company, totals: OwnerDashboard["totals"], databaseMb: number, sales: Sales | null): Move[] {
  const moves: Move[] = [];
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  if (totals.pastDue) moves.push({ title: `Contact ${many(totals.pastDue, "dealer", "dealers")} with an overdue payment`,
    why: "Find out why before it becomes a cancellation.", go: "dealers" });
  if (databaseMb >= 400) moves.push({ title: "Free up or upgrade the database", why: `${Math.round(databaseMb)} of 500 MB is used. At the limit, dealers can't save anything.` });
  if (sales?.due) moves.push({ title: `Do ${many(sales.due, "sales action", "sales actions")} due today or earlier`,
    why: "Agreed follow-ups come before new prospects.", go: "sales" });
  if (sales?.stale) moves.push({ title: `Delete ${many(sales.stale, "prospect", "prospects")} with no reply for 90 days`,
    why: "Your outreach rules set this limit.", go: "sales" });
  return [...moves, ...company.decisions.map(({ title, why }) => ({ title, why }))];
}
