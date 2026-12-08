import { Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { metaConfigured } from "@/lib/ads/meta";
import { syncMetaSpend } from "@/lib/ads/sync";
import { datum, sarajevoDateOnly, sarajevoStartOfDay } from "@/lib/cms/datum";
import { META_USD_TO_KM } from "@/lib/ads/currency";
import {
  profitAsIfSold,
  profitByDay,
  profitByProductDay,
  productAlerts,
  type DayProfit,
} from "@/lib/orders/profit";
import { listAllProductNames, fillDayProfit } from "@/lib/orders/productAnalytics";
import { countUnsynced, listOrders } from "@/lib/orders/repo";
import { latestCutoffDate } from "@/lib/orders/cutoffs";
import { shopStats } from "@/lib/orders/dashboard";
import {
  bySource,
  byCampaign,
  dailySeries,
  fillDays,
  kpi,
  topCities,
  topProducts,
  type Period,
} from "@/lib/orders/stats";
import { STATUS_CLASS, STATUS_LABEL, type OrderStatus } from "@/lib/orders/types";
import DashboardPeriod from "@/components/admin/DashboardPeriod";
import DanPicker from "@/components/admin/DanPicker";
import OrdersChart from "@/components/admin/OrdersChart";
import ProductTrendChart from "@/components/admin/ProductTrendChart";
import ProductAnalyticsControls from "@/components/admin/ProductAnalyticsControls";
import ProductProfitTable from "@/components/admin/ProductProfitTable";

export const dynamic = "force-dynamic";

/* ---------- pomoćno: rasponi datuma ---------- */

/**
 * Zadani period (bez period/from/to u URL-u) je "od zadnjeg presjeka" ako
 * admin ima napravljen bar jedan (vidi /admin/presjeci), inače stari zadani
 * "30 dana" — da se ponašanje ne promijeni dok presjek ne postoji. Stariji
 * period ostaje dostupan preko ostalih čipova (90 dana, prošli mjesec,
 * datum od-do) — presjek ništa ne sakriva, samo mijenja šta je zadano.
 */
function resolvePeriod(
  period: string | undefined,
  from?: string,
  to?: string,
  cutoffDate?: string | null
): { range: Period; fromDate: Date; toDate: Date; label: string } {
  const now = new Date();

  if (period === "cutoff" && cutoffDate) {
    const f = sarajevoStartOfDay(new Date(`${cutoffDate}T12:00:00Z`));
    return {
      range: { from: f.toISOString() },
      fromDate: f,
      toDate: now,
      label: `od presjeka ${cutoffDate.split("-").reverse().join(".")}.`,
    };
  }

  if (from || to) {
    const f = from ? new Date(from) : sarajevoStartOfDay(new Date(now.getTime() - 29 * 864e5));
    const t = to ? new Date(to) : now;
    return {
      range: { from: f.toISOString(), to: t.toISOString() },
      fromDate: f,
      toDate: t,
      label: "izabrani period",
    };
  }

  switch (period) {
    case "7d": {
      const f = sarajevoStartOfDay(new Date(now.getTime() - 6 * 864e5));
      return { range: { from: f.toISOString() }, fromDate: f, toDate: now, label: "7 dana" };
    }
    case "90d": {
      const f = sarajevoStartOfDay(new Date(now.getTime() - 89 * 864e5));
      return { range: { from: f.toISOString() }, fromDate: f, toDate: now, label: "90 dana" };
    }
    case "month": {
      const f = new Date(now.getFullYear(), now.getMonth(), 1);
      return { range: { from: f.toISOString() }, fromDate: f, toDate: now, label: "ovaj mjesec" };
    }
    case "lastmonth": {
      const f = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const t = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, -1);
      return {
        range: { from: f.toISOString(), to: t.toISOString() },
        fromDate: f,
        toDate: t,
        label: "prošli mjesec",
      };
    }
    default: {
      if (!period && cutoffDate) {
        const f = sarajevoStartOfDay(new Date(`${cutoffDate}T12:00:00Z`));
        return {
          range: { from: f.toISOString() },
          fromDate: f,
          toDate: now,
          label: `od presjeka ${cutoffDate.split("-").reverse().join(".")}.`,
        };
      }
      const f = sarajevoStartOfDay(new Date(now.getTime() - 29 * 864e5));
      return { range: { from: f.toISOString() }, fromDate: f, toDate: now, label: "30 dana" };
    }
  }
}

type ApPeriodKey = "3d" | "7d" | "30d" | "month" | "all";
const AP_PERIOD_KEYS: ApPeriodKey[] = ["3d", "7d", "30d", "month", "all"];

/** Period za "Analitika po proizvodu" — nezavisan od glavnog perioda dashboarda gore. */
function apRangeFor(key: ApPeriodKey, todayStr: string): { from: string; to: string } {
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

// Potrošnja iz Mete se osvježi u pozadini kad se dashboard otvori (najviše
// jednom u 10 min), pa brojke nisu stare do dnevnog cron-a u 6:00. Vidi se
// pri sljedećem učitavanju stranice.
let lastMetaRefresh = 0;

const km = (v: number) => `${v.toLocaleString("bs-BA")} KM`;

/* ---------- stranica ---------- */

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    from?: string;
    to?: string;
    dan?: string;
    apProizvod?: string;
    apPeriod?: string;
  }>;
}) {
  const sp = await searchParams;
  if (metaConfigured() && Date.now() - lastMetaRefresh > 10 * 60_000) {
    lastMetaRefresh = Date.now();
    after(async () => {
      try {
        await syncMetaSpend(
          sarajevoDateOnly(new Date(Date.now() - 3 * 864e5)),
          sarajevoDateOnly(new Date())
        );
      } catch (e) {
        console.error("[dashboard] osvježavanje Meta potrošnje palo:", e);
      }
    });
  }
  const cutoffDate = await latestCutoffDate();
  const { range, fromDate, toDate, label } = resolvePeriod(sp.period, sp.from, sp.to, cutoffDate);

  const now = new Date();
  const todayRange: Period = { from: sarajevoStartOfDay(now).toISOString() };
  const d7: Period = {
    from: sarajevoStartOfDay(new Date(now.getTime() - 6 * 864e5)).toISOString(),
  };
  const d30: Period = {
    from: sarajevoStartOfDay(new Date(now.getTime() - 29 * 864e5)).toISOString(),
  };

  // Sve sekvencijalno — vidi komentar u stats.ts o poolu konekcija.
  const today = await kpi(todayRange);
  const todayStr = sarajevoDateOnly(now);
  const profitToday = await profitAsIfSold(todayRange, todayStr, todayStr);
  const todayManualQty = profitToday.rows.reduce((s, r) => s + r.manualQty, 0);
  const byDay = await profitByDay(sarajevoDateOnly(new Date(now.getTime() - 13 * 864e5)), todayStr);
  const alerts = await productAlerts(2);
  const izabraniDan = /^\d{4}-\d{2}-\d{2}$/.test(sp.dan ?? "") ? sp.dan! : "";
  const izDanRange = byDay.find((d) => d.day === izabraniDan);
  const danProfit = izabraniDan
    ? izDanRange ?? (await profitByDay(izabraniDan, izabraniDan))[0] ?? {
        day: izabraniDan,
        orders: 0,
        revenue: 0,
        cost: 0,
        adSpend: 0,
        profit: 0,
      }
    : null;
  const week = await kpi(d7);
  const month = await kpi(d30);
  const all = await kpi({});
  const period = await kpi(range);
  const series = fillDays(await dailySeries(range), fromDate, toDate);
  const products = await topProducts(range);
  const profit = await profitAsIfSold(
    range,
    sarajevoDateOnly(fromDate),
    sarajevoDateOnly(toDate)
  );
  // "stock" u profitAsIfSold je uvijek SVE VRIJEME (kupljeno − prodano,
  // bez obzira na izabrani period dashboarda) — isti prag kao boja na
  // listi Proizvoda (ProductsTable.tsx).
  const LOW_STOCK = 5;
  const lowStock = profit.rows.filter(
    (r) => r.stock !== null && r.stock < LOW_STOCK
  );
  const productDaysMap = await profitByProductDay(
    sarajevoDateOnly(fromDate),
    sarajevoDateOnly(toDate)
  );
  const productDays = [...productDaysMap.entries()] as [string, DayProfit[]][];
  const apPeriod = (
    AP_PERIOD_KEYS.includes(sp.apPeriod as ApPeriodKey) ? sp.apPeriod : "7d"
  ) as ApPeriodKey;
  const apNames = await listAllProductNames();
  const apProizvod =
    sp.apProizvod && apNames.includes(sp.apProizvod)
      ? sp.apProizvod
      : products[0]?.productName && apNames.includes(products[0].productName)
      ? products[0].productName
      : apNames[0] ?? "";
  const { from: apFrom, to: apTo } = apRangeFor(apPeriod, todayStr);
  const apProductDaysMap = apProizvod
    ? await profitByProductDay(apFrom, apTo)
    : new Map<string, DayProfit[]>();
  const apSeries = fillDayProfit(
    apProductDaysMap.get(apProizvod) ?? [],
    new Date(`${apFrom}T12:00:00`),
    new Date(`${apTo}T12:00:00`)
  ).sort((a, b) => a.day.localeCompare(b.day));
  const apTotals = apSeries.reduce(
    (a, d) => ({
      orders: a.orders + d.orders,
      revenue: a.revenue + d.revenue,
      cost: a.cost + d.cost,
      adSpend: a.adSpend + d.adSpend,
      profit: a.profit + d.profit,
    }),
    { orders: 0, revenue: 0, cost: 0, adSpend: 0, profit: 0 }
  );

  const cities = await topCities(range);
  const sources = await bySource(range);
  const campaigns = await byCampaign(range);
  const unsynced = await countUnsynced();
  const latest = await listOrders({ page: 1, perPage: 8 });
  const shop = await shopStats();

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Dashboard</h1>
          <p>
            Svi iznosi su <b>vrijednost proizvoda, bez dostave</b> —
            dostavu kupac plaća kuriru i nije prihod shopa. Realizovan
            promet računa se samo iz <b>dostavljenih</b> narudžbi.
          </p>
        </div>
        <div className="adm-head-actions">
          <Link className="adm-btn" href="/admin/orders">
            SVE NARUDŽBE →
          </Link>
        </div>
      </div>

      {alerts.length > 0 ? (
        <div className="adm-note adm-note-err" style={{ marginBottom: 12 }}>
          <b>⚠️ Provjeri reklame:</b>
          <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
            {alerts.map((a, i) => (
              <li key={i}>
                {a.kind === "no_sale" ? (
                  <>
                    <b>{a.productName}</b> — potrošeno {km(a.spend)} zadnja{" "}
                    {a.days === 1 ? "1 dan" : `${a.days} dana`}, nema nijedne
                    prodaje.
                  </>
                ) : (
                  <>
                    <b>{a.productName}</b> je u minusu ({km(a.profit ?? 0)},
                    sve vrijeme) — nabavna i reklame pojedu više od prihoda.
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {lowStock.length > 0 ? (
        <div className="adm-note adm-note-warn" style={{ marginBottom: 12 }}>
          <b>📦 Malo zaliha:</b>
          <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
            {lowStock.map((r) => (
              <li key={r.productName}>
                <Link href="/admin/products">
                  <b>{r.productName}</b>
                </Link>{" "}
                —{" "}
                {r.stock !== null && r.stock <= 0
                  ? "rasprodano"
                  : `samo ${r.stock} kom`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {unsynced > 0 ? (
        <div className="adm-note adm-note-err">
          <b>
            {unsynced}{" "}
            {unsynced === 1 ? "narudžba nije" : "narudžbi nije"} sinhronizovano
            sa Google Sheets.
          </b>{" "}
          Sve su sigurne u bazi.{" "}
          <Link
            className="adm-btn adm-btn-sm"
            style={{ marginLeft: 8 }}
            href="/admin/orders?unsynced=1"
          >
            PRIKAŽI I POKUŠAJ PONOVO
          </Link>
        </div>
      ) : null}

      {/* ---------- DANAS ---------- */}
      <div className="adm-card-title" style={{ marginTop: 4 }}>
        Danas
      </div>
      <div className="adm-kpi-grid">
        <div className="adm-kpi">
          <span>Narudžbi</span>
          <b>{profitToday.orders}</b>
          {todayManualQty > 0 ? (
            <small>uklj. {todayManualQty} ručno (brzi brojač)</small>
          ) : null}
        </div>
        <div className="adm-kpi">
          <span>Vrijednost proizvoda</span>
          <b>{km(profitToday.revenue)}</b>
          <small>kurir naplati {km(today.collected)} (sa dostavom)</small>
        </div>
        <div className="adm-kpi">
          <span>Prosječna narudžba</span>
          <b>
            {km(
              profitToday.orders > 0
                ? Math.round((profitToday.revenue / profitToday.orders) * 100) / 100
                : 0
            )}
          </b>
        </div>
        <div className="adm-kpi adm-kpi-accent">
          <span>Dostavljene</span>
          <b>{today.delivered}</b>
          <small>{km(today.realized)} realizovano</small>
        </div>
        <div className="adm-kpi adm-kpi-warn">
          <span>Vraćene</span>
          <b>{today.returned}</b>
        </div>
        <div className="adm-kpi adm-kpi-bad">
          <span>Otkazane</span>
          <b>{today.cancelled}</b>
        </div>
      </div>

      <div className="adm-card-title" style={{ marginTop: 18 }}>
        Zarada danas
      </div>
      <p className="adm-hint" style={{ marginBottom: 10 }}>
        Isti račun kao dolje u „Zarada“, samo za današnji dan — sve
        današnje narudžbe kao da su prodane, minus nabavna cijena i
        minus reklame potrošene danas.
      </p>
      <div className="adm-kpi-grid">
        <div className="adm-kpi">
          <span>Prihod danas</span>
          <b>{km(profitToday.revenue)}</b>
          <small>{profitToday.orders} narudžbi</small>
        </div>
        <div className="adm-kpi">
          <span>Nabavna cijena</span>
          <b>−{km(profitToday.cost)}</b>
        </div>
        <div className="adm-kpi">
          <span>Reklame danas</span>
          <b>−{km(profitToday.adSpend)}</b>
        </div>
        {profitToday.otherCosts > 0 ? (
          <div className="adm-kpi">
            <span>Ostali troškovi danas</span>
            <b>−{km(profitToday.otherCosts)}</b>
          </div>
        ) : null}
        <div className="adm-kpi">
          <span>ČISTA ZARADA DANAS</span>
          <b style={{ color: profitToday.profit >= 0 ? "#148a4b" : "#b3261e" }}>
            {km(profitToday.profit)}
          </b>
          <small>
            {profitToday.revenue > 0
              ? `marža ${Math.round((profitToday.profit / profitToday.revenue) * 1000) / 10}%`
              : ""}
          </small>
        </div>
      </div>

      <div className="adm-card-title" id="zarada-po-danima" style={{ marginTop: 18, scrollMarginTop: 110 }}>
        Zarada po danima
      </div>
      <div style={{ marginBottom: 12 }}>
        <DanPicker today={todayStr} />
      </div>

      {danProfit ? (
        <div className="adm-kpi-grid" style={{ marginBottom: 16 }}>
          <div className="adm-kpi">
            <span>{izabraniDan} — narudžbi</span>
            <b>{danProfit.orders}</b>
          </div>
          <div className="adm-kpi">
            <span>Prihod</span>
            <b>{km(danProfit.revenue)}</b>
          </div>
          <div className="adm-kpi">
            <span>Nabavna + reklame + ostalo</span>
            <b>−{km(danProfit.cost + danProfit.adSpend + danProfit.otherCosts)}</b>
          </div>
          <div className="adm-kpi">
            <span>ZARADA TOG DANA</span>
            <b style={{ color: danProfit.profit >= 0 ? "#148a4b" : "#b3261e" }}>
              {km(danProfit.profit)}
            </b>
            <small>
              {danProfit.revenue > 0
                ? `marža ${Math.round((danProfit.profit / danProfit.revenue) * 1000) / 10}%`
                : ""}
            </small>
          </div>
        </div>
      ) : null}

      <p className="adm-hint" style={{ marginBottom: 8 }}>Zadnjih 14 dana:</p>
      <div className="adm-table-wrap" style={{ border: "none" }}>
        <table className="adm-table" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th>Datum</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Narudž.</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Prihod</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Nabavna</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Reklame</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Ostalo</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Zarada</th>
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Marža</th>
            </tr>
          </thead>
          <tbody>
            {byDay.map((d) => (
              <tr key={d.day}>
                <td style={{ whiteSpace: "nowrap" }}>
                  {d.day === todayStr ? <b>{d.day} · danas</b> : d.day}
                </td>
                <td style={{ textAlign: "right" }}>{d.orders || "—"}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{km(d.revenue)}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }} className="adm-hint">
                  {d.cost > 0 ? `−${km(d.cost)}` : "—"}
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }} className="adm-hint">
                  {d.adSpend > 0 ? `−${km(d.adSpend)}` : "—"}
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }} className="adm-hint">
                  {d.otherCosts > 0 ? `−${km(d.otherCosts)}` : "—"}
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <b style={{ color: d.profit >= 0 ? "#148a4b" : "#b3261e" }}>{km(d.profit)}</b>
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }} className="adm-hint">
                  {d.revenue > 0 ? `${Math.round((d.profit / d.revenue) * 1000) / 10}%` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ---------- 7 / 30 DANA ---------- */}
      <div className="adm-row" style={{ marginTop: 14 }}>
        {[
          { t: "Posljednjih 7 dana", k: week },
          { t: "Posljednjih 30 dana", k: month },
        ].map(({ t, k }) => (
          <div className="adm-card" key={t}>
            <div className="adm-card-title">{t}</div>
            <div className="adm-kpi-grid">
              <div className="adm-kpi">
                <span>Narudžbe</span>
                <b>{k.orders}</b>
              </div>
              <div className="adm-kpi">
                <span>Vrijednost proizvoda</span>
                <b>{km(k.revenue)}</b>
              </div>
              <div className="adm-kpi">
                <span>Prosjek</span>
                <b>{km(k.avg)}</b>
              </div>
              <div className="adm-kpi adm-kpi-accent">
                <span>Realizovano</span>
                <b>{km(k.realized)}</b>
                <small>{k.delivered} dostavljeno</small>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ---------- GRAFIKON ---------- */}
      <div className="adm-card">
        <div
          className="adm-card-title"
          style={{ display: "flex", justifyContent: "space-between", gap: 12 }}
        >
          <span>Narudžbe i promet po danima — {label}</span>
        </div>
        <Suspense fallback={<div className="adm-hint">Učitavam…</div>}>
          <DashboardPeriod cutoffDate={cutoffDate} />
        </Suspense>
        <div style={{ marginTop: 16 }}>
          <OrdersChart data={series} />
        </div>
        <div className="adm-kpi-grid" style={{ marginTop: 16 }}>
          <div className="adm-kpi">
            <span>Narudžbe u periodu</span>
            <b>{period.orders}</b>
          </div>
          <div className="adm-kpi">
            <span>Vrijednost proizvoda</span>
            <b>{km(period.revenue)}</b>
            <small>bez dostave ({km(period.shipping)})</small>
          </div>
          <div className="adm-kpi adm-kpi-accent">
            <span>Realizovan promet</span>
            <b>{km(period.realized)}</b>
            <small>samo dostavljene</small>
          </div>
          <div className="adm-kpi">
            <span>Delivery rate</span>
            <b>{period.deliveryRate}%</b>
            <small>
              {period.delivered} dostavljeno / {period.returned} vraćeno
            </small>
          </div>
          <div className="adm-kpi adm-kpi-warn">
            <span>Return rate</span>
            <b>{period.returnRate}%</b>
          </div>
          <div className="adm-kpi adm-kpi-bad">
            <span>Cancellation rate</span>
            <b>{period.cancellationRate}%</b>
            <small>{period.cancelled} otkazano</small>
          </div>
        </div>
      </div>

      {/* ---------- ANALITIKA PO PROIZVODU ---------- */}
      <div className="adm-card" id="analitika-proizvoda" style={{ scrollMarginTop: 110 }}>
        <div className="adm-card-title">Analitika po proizvodu</div>
        <p className="adm-hint" style={{ marginBottom: 14 }}>
          Izaberi proizvod i period da vidiš kako se baš taj proizvod prodaje
          dan-po-dan — isti račun zarade kao gore (prihod − nabavna − reklame),
          samo filtrirano na jedan proizvod.
        </p>
        <ProductAnalyticsControls products={apNames} product={apProizvod} period={apPeriod} />

        {apProizvod === "" ? (
          <p className="adm-hint" style={{ marginTop: 16 }}>
            Nema proizvoda za prikaz.
          </p>
        ) : (
          <>
            <div className="adm-kpi-grid" style={{ marginTop: 16 }}>
              <div className="adm-kpi">
                <span>Narudžbi</span>
                <b>{apTotals.orders}</b>
              </div>
              <div className="adm-kpi">
                <span>Prihod</span>
                <b>{km(apTotals.revenue)}</b>
              </div>
              <div className="adm-kpi">
                <span>Nabavna cijena</span>
                <b>−{km(apTotals.cost)}</b>
              </div>
              <div className="adm-kpi">
                <span>Potrošeno na reklame</span>
                <b>−{km(apTotals.adSpend)}</b>
              </div>
              <div className="adm-kpi adm-kpi-accent">
                <span>ČISTA ZARADA</span>
                <b style={{ color: apTotals.profit >= 0 ? "#148a4b" : "#b3261e" }}>
                  {km(apTotals.profit)}
                </b>
                <small>
                  {apTotals.revenue > 0
                    ? `marža ${Math.round((apTotals.profit / apTotals.revenue) * 1000) / 10}%`
                    : ""}
                </small>
              </div>
            </div>
            <div style={{ marginTop: 16 }}>
              <ProductTrendChart data={apSeries} />
            </div>
          </>
        )}
      </div>

      {/* ---------- STATUSI ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">Status narudžbi — {label}</div>
        <div className="adm-chips">
          {(
            [
              ["NEW", period.countNew],
              ["CONFIRMED", period.confirmed],
              ["PACKING", period.packing],
              ["SHIPPED", period.shipped],
              ["DELIVERED", period.delivered],
              ["RETURNED", period.returned],
              ["CANCELLED", period.cancelled],
            ] as [OrderStatus, number][]
          ).map(([st, count]) => (
            <Link
              key={st}
              className="adm-chip"
              href={`/admin/orders?status=${st}`}
              title={`Prikaži: ${STATUS_LABEL[st]}`}
            >
              <span className={`adm-st ${STATUS_CLASS[st]}`} style={{ marginRight: 6 }}>
                {STATUS_LABEL[st]}
              </span>
              {count}
            </Link>
          ))}
        </div>
      </div>

      {/* ---------- TOP PROIZVODI ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">Najprodavaniji proizvodi — {label}</div>
        {products.length === 0 ? (
          <p className="adm-hint">Nema narudžbi u ovom periodu.</p>
        ) : (
          <div className="adm-table-wrap" style={{ border: "none" }}>
            <table className="adm-table" style={{ minWidth: 820 }}>
              <thead>
                <tr>
                  <th>Proizvod</th>
                  <th style={{ textAlign: "right" }}>Narudžbi</th>
                  <th style={{ textAlign: "right" }}>Komada</th>
                  <th style={{ textAlign: "right" }}>Proizvodi</th>
                  <th style={{ textAlign: "right" }}>Dostavljeno</th>
                  <th style={{ textAlign: "right" }}>Vraćeno</th>
                  <th style={{ textAlign: "right" }}>Otkazano</th>
                  <th style={{ textAlign: "right" }}>Realizovano</th>
                  <th style={{ textAlign: "right" }}>Delivery</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.productName}>
                    <td>
                      <Link
                        href={`/admin/orders?product=${encodeURIComponent(p.productName)}`}
                      >
                        {p.productName}
                      </Link>
                    </td>
                    <td style={{ textAlign: "right" }}>{p.orders}</td>
                    <td style={{ textAlign: "right" }}>{p.quantity}</td>
                    <td style={{ textAlign: "right" }}>{km(p.revenue)}</td>
                    <td style={{ textAlign: "right" }}>{p.delivered}</td>
                    <td style={{ textAlign: "right" }}>{p.returned}</td>
                    <td style={{ textAlign: "right" }}>{p.cancelled}</td>
                    <td style={{ textAlign: "right" }}>
                      <b>{km(p.realized)}</b>
                    </td>
                    <td style={{ textAlign: "right" }}>{p.deliveryRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------- ZARADA (kao da je sve prodano) ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">Zarada — {label}</div>
        <p className="adm-hint" style={{ marginBottom: 14 }}>
          Računa se <b>kao da je sve prodano</b>: sve narudžbe iz perioda
          (bez obzira na status), vrijednost proizvoda bez dostave, minus
          nabavna cijena (stvarna prosječna iz <b>Nabavka robe</b>, ako je uneseno; inače cijena iz proizvoda) i minus sav novac potrošen na reklame (Meta u USD
          pretvoren u KM po kursu {META_USD_TO_KM}).
        </p>
        <div className="adm-kpi-grid">
          <div className="adm-kpi">
            <span>Prihod</span>
            <b>{km(profit.revenue)}</b>
            <small>{profit.orders} narudžbi · {profit.quantity} kom</small>
          </div>
          <div className="adm-kpi">
            <span>Nabavna cijena</span>
            <b>−{km(profit.cost)}</b>
          </div>
          {profit.purchasedCost > 0 ? (
            <div className="adm-kpi">
              <span>Uloženo u robu</span>
              <b>{km(profit.purchasedCost)}</b>
              <small>sve nabavke (unosi se u Nabavka robe)</small>
            </div>
          ) : null}
          <div className="adm-kpi">
            <span>Reklame</span>
            <b>−{km(profit.adSpend)}</b>
          </div>
          {profit.otherCosts > 0 ? (
            <div className="adm-kpi">
              <span>Ostali troškovi</span>
              <b>−{km(profit.otherCosts)}</b>
            </div>
          ) : null}
          <div className="adm-kpi">
            <span>ZARADA</span>
            <b style={{ color: profit.profit >= 0 ? "#148a4b" : "#b3261e" }}>
              {km(profit.profit)}
            </b>
            <small>
              {profit.revenue > 0
                ? `marža ${Math.round((profit.profit / profit.revenue) * 1000) / 10}%`
                : ""}
            </small>
          </div>
        </div>

        {profit.rows.length > 0 ? (
          <>
            <ProductProfitTable rows={profit.rows} byDay={productDays} />
            <p className="adm-hint" style={{ marginTop: 8 }}>
              Klikni na proizvod da vidiš potrošnju/zaradu dan-po-dan za
              izabrani period. <b>Treba još</b> = koliko komada tog proizvoda
              treba prodati (po dosadašnjoj marži) da reklame koje su na
              njega potrošene budu pokrivene.
            </p>
          </>
        ) : (
          <p className="adm-hint">Nema narudžbi ni reklama u ovom periodu.</p>
        )}
        <p className="adm-hint" style={{ marginTop: 10 }}>
          Nabavna cijena se upisuje u{" "}
          <Link href="/admin/products">uređivaču proizvoda</Link>; reklame se
          same povlače iz Mete, ručni unos je u{" "}
          <Link href="/admin/troskovi">Troškovi reklama</Link>.
        </p>
      </div>

      {/* ---------- GRADOVI + MARKETING ---------- */}
      <div className="adm-detail-grid">
        <div className="adm-card">
          <div className="adm-card-title">Top gradovi — {label}</div>
          {cities.length === 0 ? (
            <p className="adm-hint">Nema podataka.</p>
          ) : (
            <table className="adm-table" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th>Grad</th>
                  <th style={{ textAlign: "right" }}>Narudžbi</th>
                  <th style={{ textAlign: "right" }}>Proizvodi</th>
                  <th style={{ textAlign: "right" }}>Dost.</th>
                  <th style={{ textAlign: "right" }}>Vrać.</th>
                </tr>
              </thead>
              <tbody>
                {cities.map((c) => (
                  <tr key={c.city}>
                    <td>
                      <Link href={`/admin/orders?city=${encodeURIComponent(c.city)}`}>
                        {c.city}
                      </Link>
                    </td>
                    <td style={{ textAlign: "right" }}>{c.orders}</td>
                    <td style={{ textAlign: "right" }}>{km(c.revenue)}</td>
                    <td style={{ textAlign: "right" }}>{c.delivered}</td>
                    <td style={{ textAlign: "right" }}>{c.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="adm-card">
          <div className="adm-card-title">Odakle dolaze narudžbe — {label}</div>
          {sources.length === 0 ? (
            <p className="adm-hint">Nema podataka.</p>
          ) : (
            <table className="adm-table" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th>Kanal</th>
                  <th style={{ textAlign: "right" }}>Narudžbi</th>
                  <th style={{ textAlign: "right" }}>Proizvodi</th>
                  <th style={{ textAlign: "right" }}>Realiz.</th>
                  <th style={{ textAlign: "right" }}>Delivery</th>
                </tr>
              </thead>
              <tbody>
                {sources.map((s) => (
                  <tr key={s.channel}>
                    <td>
                      <b>{s.channel}</b>
                    </td>
                    <td style={{ textAlign: "right" }}>{s.orders}</td>
                    <td style={{ textAlign: "right" }}>{km(s.revenue)}</td>
                    <td style={{ textAlign: "right" }}>{km(s.realized)}</td>
                    <td style={{ textAlign: "right" }}>{s.deliveryRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="adm-hint" style={{ marginTop: 10 }}>
            „direct&rdquo; znači da nije bilo UTM parametra ni referrera — npr.
            kupac je upisao adresu ručno ili došao iz aplikacije.
          </p>
        </div>
      </div>

      {/* ---------- KAMPANJE ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">
          Facebook / Instagram kampanje — {label}
        </div>
        {campaigns.length === 0 ? (
          <p className="adm-hint">
            Još nema narudžbi sa UTM kampanjom. Kad u oglasu staviš link sa{" "}
            <code>?utm_source=facebook&utm_campaign=naziv&utm_content=oglas1</code>
            , ovdje ćeš vidjeti koliko je koji oglas donio stvarnih narudžbi.
          </p>
        ) : (
          <div className="adm-table-wrap" style={{ border: "none" }}>
            <table className="adm-table" style={{ minWidth: 700 }}>
              <thead>
                <tr>
                  <th>Kampanja</th>
                  <th>Oglas / sadržaj</th>
                  <th style={{ textAlign: "right" }}>Narudžbi</th>
                  <th style={{ textAlign: "right" }}>Proizvodi</th>
                  <th style={{ textAlign: "right" }}>Realizovano</th>
                  <th style={{ textAlign: "right" }}>Vraćeno</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((c) => (
                  <tr key={`${c.campaign}|${c.content}`}>
                    <td>{c.campaign}</td>
                    <td>{c.content}</td>
                    <td style={{ textAlign: "right" }}>{c.orders}</td>
                    <td style={{ textAlign: "right" }}>{km(c.revenue)}</td>
                    <td style={{ textAlign: "right" }}>
                      <b>{km(c.realized)}</b>
                    </td>
                    <td style={{ textAlign: "right" }}>{c.returned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------- UKUPNO OD POČETKA ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">Ukupno od početka</div>
        <div className="adm-kpi-grid">
          <div className="adm-kpi">
            <span>Narudžbi</span>
            <b>{all.orders}</b>
          </div>
          <div className="adm-kpi">
            <span>Vrijednost proizvoda</span>
            <b>{km(all.revenue)}</b>
            <small>kurir naplatio {km(all.collected)}</small>
          </div>
          <div className="adm-kpi adm-kpi-accent">
            <span>Realizovan promet</span>
            <b>{km(all.realized)}</b>
            <small>samo dostavljene</small>
          </div>
          <div className="adm-kpi">
            <span>Prosječna narudžba</span>
            <b>{km(all.avg)}</b>
          </div>
          <div className="adm-kpi">
            <span>Delivery rate</span>
            <b>{all.deliveryRate}%</b>
          </div>
          <div className="adm-kpi adm-kpi-bad">
            <span>Cancellation rate</span>
            <b>{all.cancellationRate}%</b>
          </div>
        </div>
      </div>

      {/* ---------- NAJNOVIJE NARUDŽBE ---------- */}
      <div className="adm-card">
        <div
          className="adm-card-title"
          style={{ display: "flex", justifyContent: "space-between" }}
        >
          <span>Najnovije narudžbe</span>
          <Link href="/admin/orders" style={{ textTransform: "none" }}>
            vidi sve →
          </Link>
        </div>
        {latest.orders.length === 0 ? (
          <p className="adm-hint">Još nema narudžbi.</p>
        ) : (
          <div className="adm-table-wrap" style={{ border: "none" }}>
            <table className="adm-table" style={{ minWidth: 640 }}>
              <tbody>
                {latest.orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/admin/orders/${o.id}`}>
                        <b>{o.orderNumber}</b>
                      </Link>
                    </td>
                    <td className="adm-hint" style={{ whiteSpace: "nowrap" }}>
                      {datum(o.createdAt)}
                    </td>
                    <td>{o.customerName}</td>
                    <td>{o.city}</td>
                    <td>{o.productName}</td>
                    <td style={{ textAlign: "right" }}>
                      <b>{km(o.totalPrice)}</b>
                    </td>
                    <td>
                      <span className={`adm-st ${STATUS_CLASS[o.status]}`}>
                        {STATUS_LABEL[o.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---------- SHOP (postojeće) ---------- */}
      <div className="adm-card">
        <div className="adm-card-title">Shop</div>
        <div className="adm-kpi-grid">
          <div className="adm-kpi">
            <span>Proizvoda</span>
            <b>{shop.total}</b>
          </div>
          <div className="adm-kpi">
            <span>Objavljeno</span>
            <b>{shop.published}</b>
          </div>
          <div className="adm-kpi">
            <span>Nacrta</span>
            <b>{shop.draft}</b>
          </div>
          <div className="adm-kpi">
            <span>Recenzija</span>
            <b>{shop.reviews}</b>
          </div>
          <div className="adm-kpi">
            <span>Fajlova u mediji</span>
            <b>{shop.media}</b>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <Link className="adm-btn" href="/admin/products">
            PROIZVODI
          </Link>
          <Link className="adm-btn" href="/admin/media">
            MEDIA
          </Link>
          <Link className="adm-btn" href="/admin/reviews">
            RECENZIJE
          </Link>
        </div>
      </div>
    </>
  );
}
