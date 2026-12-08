import type { DayProfit } from "@/lib/orders/profit";

/**
 * Grafikon za JEDAN proizvod, po danu — stupci = narudžbe (lijeva skala),
 * linija = čista zarada u KM (desna skala, MOŽE biti negativna, za
 * razliku od OrdersChart.tsx gdje je promet uvijek ≥ 0). Isti čist-SVG
 * pristup kao OrdersChart.tsx (bez biblioteke za grafikone).
 */
export default function ProductTrendChart({ data }: { data: DayProfit[] }) {
  if (data.length === 0) {
    return <p className="adm-hint">Nema podataka za prikaz u ovom periodu.</p>;
  }

  const W = 900;
  const H = 240;
  const padL = 38;
  const padR = 56;
  const padT = 14;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const maxOrders = Math.max(1, ...data.map((d) => d.orders));
  const minProfit = Math.min(0, ...data.map((d) => d.profit));
  const maxProfit = Math.max(0, 1, ...data.map((d) => d.profit));
  const profitRange = maxProfit - minProfit || 1;

  const bandW = innerW / data.length;
  const barW = Math.max(2, Math.min(26, bandW * 0.6));

  const x = (i: number) => padL + bandW * i + bandW / 2;
  const yOrders = (v: number) => padT + innerH - (v / maxOrders) * innerH;
  const yProfit = (v: number) => padT + innerH - ((v - minProfit) / profitRange) * innerH;
  const zeroY = yProfit(0);

  const linePts = data.map((d, i) => `${x(i)},${yProfit(d.profit)}`).join(" ");
  const grid = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(data.length / 12));

  const dayLabel = (iso: string) => {
    const [, m, d] = iso.split("-");
    return `${Number(d)}.${Number(m)}.`;
  };
  const kmRound = (v: number) => `${Math.round(v)}`;

  return (
    <>
      <div className="adm-chart-wrap">
        <svg
          className="adm-chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Narudžbe i zarada po danima za izabrani proizvod"
          preserveAspectRatio="xMidYMid meet"
        >
          {grid.map((g) => {
            const y = padT + innerH - g * innerH;
            return (
              <g key={g}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#e8eaee" strokeWidth="1" />
                <text x={padL - 7} y={y + 3.5} textAnchor="end" fontSize="10" fill="#8b919b">
                  {Math.round(maxOrders * g)}
                </text>
                <text x={W - padR + 7} y={y + 3.5} textAnchor="start" fontSize="10" fill="#148a4b">
                  {kmRound(minProfit + profitRange * g)}
                </text>
              </g>
            );
          })}

          {minProfit < 0 ? (
            <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="#c9ccd2" strokeWidth="1" strokeDasharray="4 3" />
          ) : null}

          {data.map((d, i) => {
            const y = yOrders(d.orders);
            const h = padT + innerH - y;
            return (
              <rect
                key={d.day}
                x={x(i) - barW / 2}
                y={y}
                width={barW}
                height={Math.max(0, h)}
                rx="2"
                fill="#14161a"
                opacity={d.orders ? 0.85 : 0}
              >
                <title>{`${dayLabel(d.day)} — ${d.orders} narudžbi, ${Math.round(d.profit)} KM zarada`}</title>
              </rect>
            );
          })}

          {data.length > 1 ? (
            <polyline points={linePts} fill="none" stroke="#148a4b" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ) : null}
          {data.map((d, i) => (
            <circle
              key={`p-${d.day}`}
              cx={x(i)}
              cy={yProfit(d.profit)}
              r={data.length > 40 ? 1.6 : 2.8}
              fill={d.profit >= 0 ? "#148a4b" : "#b3261e"}
            >
              <title>{`${dayLabel(d.day)} — ${Math.round(d.profit)} KM zarada`}</title>
            </circle>
          ))}

          {data.map((d, i) =>
            i % labelEvery === 0 || i === data.length - 1 ? (
              <text key={`l-${d.day}`} x={x(i)} y={H - 12} textAnchor="middle" fontSize="10" fill="#8b919b">
                {dayLabel(d.day)}
              </text>
            ) : null
          )}
        </svg>
      </div>

      <div className="adm-chart-legend">
        <span>
          <i style={{ background: "#14161a" }} />
          Narudžbe (lijeva skala)
        </span>
        <span>
          <i style={{ background: "#148a4b" }} />
          Čista zarada u KM (desna skala)
        </span>
      </div>
    </>
  );
}
