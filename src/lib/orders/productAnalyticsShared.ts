// Tipovi/konstante bez DB importa — mora biti odvojeno od
// productAnalytics.ts (koji uvozi sql() iz cms/db.ts), inače klijentska
// komponenta koja uvozi SAMO tipove povuče cijeli "postgres" paket u
// browser bundle (vidi ProductAnalyticsClient.tsx).

export type ApPeriodKey = "3d" | "7d" | "30d" | "month" | "all";

export const AP_PERIODS: { key: ApPeriodKey; label: string }[] = [
  { key: "3d", label: "Zadnja 3 dana" },
  { key: "7d", label: "Zadnjih 7 dana" },
  { key: "30d", label: "Zadnjih 30 dana" },
  { key: "month", label: "Ovaj mjesec" },
  { key: "all", label: "Sve vrijeme" },
];
const AP_PERIOD_KEYS = AP_PERIODS.map((p) => p.key);

export function isApPeriodKey(v: unknown): v is ApPeriodKey {
  return typeof v === "string" && (AP_PERIOD_KEYS as string[]).includes(v);
}

export interface ApTotals {
  orders: number;
  revenue: number;
  cost: number;
  adSpend: number;
  profit: number;
}
