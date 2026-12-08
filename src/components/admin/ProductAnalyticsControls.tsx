"use client";

import { useRouter, useSearchParams } from "next/navigation";

const PERIODS = [
  { key: "3d", label: "Zadnja 3 dana" },
  { key: "7d", label: "Zadnjih 7 dana" },
  { key: "30d", label: "Zadnjih 30 dana" },
  { key: "month", label: "Ovaj mjesec" },
  { key: "all", label: "Sve vrijeme" },
];

/** Birač proizvoda + period za "Analitika po proizvodu" na dashboardu — ide u URL (?apProizvod=, ?apPeriod=), isti obrazac kao DanPicker.tsx. */
export default function ProductAnalyticsControls({
  products,
  product,
  period,
}: {
  products: string[];
  product: string;
  period: string;
}) {
  const router = useRouter();
  const params = useSearchParams();

  function set(key: "apProizvod" | "apPeriod", value: string) {
    const next = new URLSearchParams(params.toString());
    next.set(key, value);
    router.push(`/admin/dashboard?${next.toString()}#analitika-proizvoda`);
  }

  return (
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
      <div className="adm-filter-group">
        <label htmlFor="ap-proizvod">Proizvod</label>
        <select
          id="ap-proizvod"
          value={product}
          onChange={(e) => set("apProizvod", e.target.value)}
          style={{ minWidth: 220 }}
        >
          {products.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <div className="adm-chips">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            className="adm-chip"
            data-active={period === p.key}
            onClick={() => set("apPeriod", p.key)}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
