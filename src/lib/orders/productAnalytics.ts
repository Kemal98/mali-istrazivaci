import { sql } from "@/lib/cms/db";
import { sarajevoDateOnly } from "@/lib/cms/datum";
import { profitByProductDay, type DayProfit } from "./profit";
import { type ApPeriodKey, type ApTotals } from "./productAnalyticsShared";

export { AP_PERIODS, isApPeriodKey, type ApPeriodKey, type ApTotals } from "./productAnalyticsShared";

type Row = Record<string, unknown>;

/** Period za "Analitika po proizvodu" — nezavisan od glavnog perioda dashboarda. */
export function apRangeFor(key: ApPeriodKey, todayStr = sarajevoDateOnly()): { from: string; to: string } {
  const now = new Date();
  switch (key) {
    case "3d":
      return { from: sarajevoDateOnly(new Date(now.getTime() - 2 * 864e5)), to: todayStr };
    case "30d":
      return { from: sarajevoDateOnly(new Date(now.getTime() - 29 * 864e5)), to: todayStr };
    case "month": {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: sarajevoDateOnly(first), to: todayStr };
    }
    case "all":
      return { from: "2000-01-01", to: todayStr };
    case "7d":
    default:
      return { from: sarajevoDateOnly(new Date(now.getTime() - 6 * 864e5)), to: todayStr };
  }
}

/**
 * Dan-po-dan serija (dopunjena nulama) + zbir za JEDAN proizvod, za
 * TAČNO zadati raspon (YYYY-MM-DD, oba dana uključena) — koristi je i
 * period-ključ varijanta ispod i prilagođeni kalendar (DatumOdDo) u
 * ProductAnalyticsClient.tsx.
 */
export async function productAnalyticsForRange(
  product: string,
  from: string,
  to: string
): Promise<{ series: DayProfit[]; totals: ApTotals }> {
  const byProduct = product ? await profitByProductDay(from, to) : new Map<string, DayProfit[]>();
  const series = fillDayProfit(
    byProduct.get(product) ?? [],
    new Date(`${from}T12:00:00`),
    new Date(`${to}T12:00:00`)
  ).sort((a, b) => a.day.localeCompare(b.day));
  const totals = series.reduce(
    (a, d) => ({
      orders: a.orders + d.orders,
      revenue: a.revenue + d.revenue,
      cost: a.cost + d.cost,
      adSpend: a.adSpend + d.adSpend,
      profit: a.profit + d.profit,
    }),
    { orders: 0, revenue: 0, cost: 0, adSpend: 0, profit: 0 }
  );
  return { series, totals };
}

/** Isto kao productAnalyticsForRange, samo preko period-ključa (3d/7d/30d/...) umjesto tačnog raspona. */
export async function productAnalyticsFor(
  product: string,
  periodKey: ApPeriodKey
): Promise<{ series: DayProfit[]; totals: ApTotals }> {
  const { from, to } = apRangeFor(periodKey);
  return productAnalyticsForRange(product, from, to);
}

/** Top proizvod po zaradi u zadnjih 7 dana — zadani izbor kad admin prvi put otvori stranicu. */
export async function topProductLast7d(names: string[]): Promise<string> {
  if (names.length === 0) return "";
  const { from, to } = apRangeFor("7d");
  const byProduct = await profitByProductDay(from, to);
  let best = "";
  let bestRevenue = -Infinity;
  for (const name of names) {
    const days = byProduct.get(name);
    if (!days) continue;
    const revenue = days.reduce((s, d) => s + d.revenue, 0);
    if (revenue > bestRevenue) {
      bestRevenue = revenue;
      best = name;
    }
  }
  return best || names[0];
}

/**
 * Svi nazivi proizvoda koji su ikad imali narudžbu/ručnu prodaju, ili
 * postoje u CMS-u (bez obzira na period) — za birač proizvoda u
 * "Analitika po proizvodu" (vidi admin/analitika/page.tsx).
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
