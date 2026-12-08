import { NextResponse } from "next/server";
import {
  productAnalyticsFor,
  productAnalyticsForRange,
  isApPeriodKey,
} from "@/lib/orders/productAnalytics";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Zaštićeno preko proxy.ts (matcher /api/admin/:path*).
//
// Klijentski birač (ProductAnalyticsClient.tsx) zove ovo na SVAKU promjenu
// proizvoda/perioda/kalendara — namjerno BEZ punog page reloada
// (router.push), da "Analitika proizvoda" ostane brza i ne vuče sve
// ostale upite sa Dashboarda. ?from=&to= (oba, YYYY-MM-DD) imaju
// prioritet nad ?period= kad su prisutna — tako kalendar radi.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const product = url.searchParams.get("product") ?? "";
  const fromRaw = url.searchParams.get("from") ?? "";
  const toRaw = url.searchParams.get("to") ?? "";

  if (!product) {
    return NextResponse.json({ series: [], totals: { orders: 0, revenue: 0, cost: 0, adSpend: 0, profit: 0 } });
  }

  if (DATE_RE.test(fromRaw) && DATE_RE.test(toRaw) && fromRaw <= toRaw) {
    const { series, totals } = await productAnalyticsForRange(product, fromRaw, toRaw);
    return NextResponse.json({ series, totals });
  }

  const periodRaw = url.searchParams.get("period") ?? "7d";
  const period = isApPeriodKey(periodRaw) ? periodRaw : "7d";
  const { series, totals } = await productAnalyticsFor(product, period);
  return NextResponse.json({ series, totals });
}
