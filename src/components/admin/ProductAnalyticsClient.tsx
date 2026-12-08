"use client";

import { useState, useTransition } from "react";
import type { DayProfit } from "@/lib/orders/profit";
import { AP_PERIODS, type ApPeriodKey, type ApTotals } from "@/lib/orders/productAnalyticsShared";
import ProductTrendChart from "./ProductTrendChart";

const km = (v: number) => `${Math.round(v).toLocaleString("bs-BA")} KM`;

/**
 * Sva interakcija ide kroz fetch na /api/admin/analitika — BEZ
 * router.push/full page reloada. Dashboard je težak (desetine upita), a
 * ova stranica treba ostati brza i odvojena od njega (zahtjev
 * 08.12.2026: "poseban dio stranice ... brže"). Prvi prikaz (initial*)
 * dolazi već popunjen sa servera, da nema praznog ekrana pri otvaranju.
 */
type Range = { period: ApPeriodKey } | { from: string; to: string };

export default function ProductAnalyticsClient({
  products,
  initialProduct,
  initialPeriod,
  initialSeries,
  initialTotals,
  today,
}: {
  products: string[];
  initialProduct: string;
  initialPeriod: ApPeriodKey;
  initialSeries: DayProfit[];
  initialTotals: ApTotals;
  /** Sarajevo YYYY-MM-DD — max za kalendar, da ne bira buduće dane. */
  today: string;
}) {
  const [product, setProduct] = useState(initialProduct);
  const [period, setPeriod] = useState<ApPeriodKey>(initialPeriod);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [series, setSeries] = useState(initialSeries);
  const [totals, setTotals] = useState(initialTotals);
  const [isPending, startTransition] = useTransition();
  const isCustom = customFrom !== "" && customTo !== "";

  async function load(nextProduct: string, range: Range) {
    const qs = new URLSearchParams({ product: nextProduct });
    if ("period" in range) qs.set("period", range.period);
    else {
      qs.set("from", range.from);
      qs.set("to", range.to);
    }
    const res = await fetch(`/api/admin/analitika?${qs.toString()}`);
    const data = await res.json();
    setSeries(data.series ?? []);
    setTotals(
      data.totals ?? { orders: 0, revenue: 0, cost: 0, adSpend: 0, profit: 0 }
    );
  }

  function onProduct(v: string) {
    setProduct(v);
    startTransition(() => load(v, isCustom ? { from: customFrom, to: customTo } : { period }));
  }
  function onPeriod(k: ApPeriodKey) {
    setPeriod(k);
    setCustomFrom("");
    setCustomTo("");
    startTransition(() => load(product, { period: k }));
  }
  function onCustomFrom(v: string) {
    setCustomFrom(v);
    if (v && customTo) startTransition(() => load(product, { from: v, to: customTo }));
  }
  function onCustomTo(v: string) {
    setCustomTo(v);
    if (customFrom && v) startTransition(() => load(product, { from: customFrom, to: v }));
  }
  function clearCustom() {
    setCustomFrom("");
    setCustomTo("");
    startTransition(() => load(product, { period }));
  }

  return (
    <div className="adm-card" id="analitika-proizvoda">
      <div className="adm-card-title">📊 Analitika po proizvodu</div>
      <p className="adm-hint" style={{ marginBottom: 14 }}>
        Izaberi proizvod i period, ili klikni direktno na kalendar (Od/Do)
        za tačan raspon — bez čekanja na cijeli dashboard, samo ovaj dio
        se osvježi.
      </p>

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div className="adm-filter-group">
          <label htmlFor="ap-proizvod">Proizvod</label>
          <select
            id="ap-proizvod"
            value={product}
            onChange={(e) => onProduct(e.target.value)}
            style={{ minWidth: 240 }}
          >
            {products.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="adm-chips">
          {AP_PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              className="adm-chip"
              data-active={!isCustom && period === p.key}
              onClick={() => onPeriod(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="adm-filter-group">
          <label htmlFor="ap-od">Od</label>
          <input
            id="ap-od"
            type="date"
            max={today}
            value={customFrom}
            onChange={(e) => onCustomFrom(e.target.value)}
          />
        </div>
        <div className="adm-filter-group">
          <label htmlFor="ap-do">Do</label>
          <input
            id="ap-do"
            type="date"
            max={today}
            value={customTo}
            onChange={(e) => onCustomTo(e.target.value)}
          />
        </div>
        {isCustom ? (
          <button type="button" className="adm-btn adm-btn-sm" onClick={clearCustom}>
            OČISTI
          </button>
        ) : null}
      </div>

      {product === "" ? (
        <p className="adm-hint" style={{ marginTop: 16 }}>
          Nema proizvoda za prikaz.
        </p>
      ) : (
        <div style={{ opacity: isPending ? 0.5 : 1, transition: "opacity 0.15s ease" }}>
          <div className="adm-kpi-grid" style={{ marginTop: 16 }}>
            <div className="adm-kpi">
              <span>Narudžbi</span>
              <b>{totals.orders}</b>
            </div>
            <div className="adm-kpi">
              <span>Prihod</span>
              <b>{km(totals.revenue)}</b>
            </div>
            <div className="adm-kpi">
              <span>Nabavna cijena</span>
              <b>−{km(totals.cost)}</b>
            </div>
            <div className="adm-kpi">
              <span>Potrošeno na reklame</span>
              <b>−{km(totals.adSpend)}</b>
            </div>
            <div className="adm-kpi adm-kpi-accent">
              <span>ČISTA ZARADA</span>
              <b style={{ color: totals.profit >= 0 ? "#148a4b" : "#b3261e" }}>
                {km(totals.profit)}
              </b>
              <small>
                {totals.revenue > 0
                  ? `marža ${Math.round((totals.profit / totals.revenue) * 1000) / 10}%`
                  : ""}
              </small>
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <ProductTrendChart data={series} />
          </div>
        </div>
      )}
    </div>
  );
}
