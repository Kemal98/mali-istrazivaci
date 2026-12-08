import { sql } from "@/lib/cms/db";
import type { DayProfit } from "./profit";

type Row = Record<string, unknown>;

/**
 * Svi nazivi proizvoda koji su ikad imali narudžbu/ručnu prodaju, ili
 * postoje u CMS-u (bez obzira na period) — za birač proizvoda u
 * "Analitika po proizvodu" na dashboardu (vidi dashboard/page.tsx).
 */
export async function listAllProductNames(): Promise<string[]> {
  const db = sql();
  const rows = await db<Row[]>`
    SELECT DISTINCT name FROM (
      SELECT naziv AS name FROM products WHERE deleted_at IS NULL
      UNION
      SELECT product_name AS name FROM orders WHERE product_name <> ''
      UNION
      SELECT product_name AS name FROM manual_sales
    ) t
    ORDER BY name`;
  return rows.map((r) => String(r.name));
}

/** Dopuni dane bez aktivnosti nulama (isti obrazac kao stats.ts fillDays), da grafikon za jedan proizvod nema praznina. */
export function fillDayProfit(rows: DayProfit[], from: Date, to: Date): DayProfit[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: DayProfit[] = [];
  const cur = new Date(from);
  cur.setHours(12, 0, 0, 0);
  const end = new Date(to);
  end.setHours(12, 0, 0, 0);

  while (cur <= end) {
    const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
    out.push(
      byDay.get(key) ?? { day: key, orders: 0, revenue: 0, cost: 0, adSpend: 0, profit: 0, otherCosts: 0 }
    );
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}
