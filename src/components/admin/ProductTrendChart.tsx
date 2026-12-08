import type { DayProfit } from "@/lib/orders/profit";

/**
 * Grafikon za JEDAN proizvod, po danu — stupci = narudžbe (lijeva skala),
 * glatka linija sa gradijentom ispod = čista zarada u KM (desna skala,
 * MOŽE biti negativna). Isti čist-SVG pristup kao OrdersChart.tsx (bez
 * biblioteke za grafikone), samo malo doteraniji izgled (zaobljeni
 * stupci, glatka kriva umjesto izlomljene linije, gradijent ispod).
 */
export default function ProductTrendChart({ data }: { data: DayProfit[] }) {
  if (data.length === 0) {
    return <p className="adm-hint">Nema podataka za prikaz u ovom periodu.</p>;
  }

  const W = 900;
  const H = 260;
  const padL = 38;
  const padR = 56;
  const padT = 16;
  const padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const maxOrders = Math.max(1, ...data.map((d) => d.orders));
  const minProfit = Math.min(0, ...data.map((d) => d.profit));
  const maxProfit = Math.max(0, 1, ...data.map((d) => d.profit));
  const profitRange = maxProfit - minProfit || 1;

  const bandW = innerW / data.length;
  const barW = Math.max(3, Math.min(30, bandW * 0.56));

  const x = (i: number) => padL + bandW * i + bandW / 2;
  const yOrders = (v: number) => padT + innerH - (v / maxOrders) * innerH;
  const yProfit = (v: number) => padT + innerH - ((v - minProfit) / profitRange) * innerH;
  const zeroY = yProfit(0);

  const pts: [number, number][] = data.map((d, i) => [x(i), yProfit(d.profit)]);

  // Glatka kriva — kvadratna Bezier kroz svaku unutrašnju tačku, završava
  // ravno u posljednjoj. Jednostavnija od catmull-rom-a, dovoljno glatka
  // za ~3-30 tačaka koliko ovaj grafikon realno prikazuje.
  function smoothPath(points: [number, number][]): string {
    if (points.length < 2) return `M ${points[0][0]} ${points[0][1]}`;
    let d = `M ${points[0][0]} ${points[0][1]}`;
    for (let i = 1; i < points.length - 1; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      d += ` Q ${x0} ${y0} ${(x0 + x1) / 2} ${(y0 + y1) / 2}`;
    }
    const [lx, ly] = points[points.length - 1];
    d += ` L ${lx} ${ly}`;
    return d;
  }

  const linePath = smoothPath(pts);
  const firstX = pts[0][0];
  const lastX = pts[pts.length - 1][0];
  const areaPath = `${linePath} L ${lastX} ${zeroY} L ${firstX} ${zeroY} Z`;

  const grid = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(data.length / 12));
  const gradId = "ap-profit-grad";

  const dayLabel = (iso: string) => {
    const [, m, d] = iso.split("-");
    return `${Number(d)}.${Number(m)}.`;
  };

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
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#148a4b" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#148a4b" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ap-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2b2e36" />
              <stop offset="100%" stopColor="#111318" />
            </linearGradient>
          </defs>

          {grid.map((g) => {
            const y = padT + innerH - g * innerH;
            return (
              <g key={g}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#eef0f3" strokeWidth="1" />
                <text x={padL - 7} y={y + 3.5} textAnchor="end" fontSize="10" fill="#9ca0a8">
                  {Math.round(maxOrders * g)}
                </text>
                <text x={W - padR + 7} y={y + 3.5} textAnchor="start" fontSize="10" fill="#148a4b">
                  {Math.round(minProfit + profitRange * g)}
                </text>
              </g>
            );
          })}

          {minProfit < 0 ? (
            <line x1={padL} x2={W - padR} y1={zeroY} y2={zeroY} stroke="#d5d8de" strokeWidth="1" strokeDasharray="4 3" />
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
                rx={Math.min(6, barW / 2)}
                fill="url(#ap-bar-grad)"
                opacity={d.orders ? 0.92 : 0}
              >
                <title>{`${dayLabel(d.day)} — ${d.orders} narudžbi, ${Math.round(d.profit)} KM zarada`}</title>
              </rect>
            );
          })}

          <path d={areaPath} fill={`url(#${gradId})`} stroke="none" />
          {data.length > 1 ? (
            <path
              d={linePath}
              fill="none"
              stroke="#148a4b"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              style={{ filter: "drop-shadow(0 2px 3px rgba(20,138,75,0.25))" }}
            />
          ) : null}
          {data.map((d, i) => (
            <circle
              key={`p-${d.day}`}
              cx={x(i)}
              cy={yProfit(d.profit)}
              r={data.length > 40 ? 2 : 3.6}
              fill={d.profit >= 0 ? "#148a4b" : "#b3261e"}
              stroke="#fff"
              strokeWidth="1.4"
            >
              <title>{`${dayLabel(d.day)} — ${Math.round(d.profit)} KM zarada`}</title>
            </circle>
          ))}

          {data.map((d, i) =>
            i % labelEvery === 0 || i === data.length - 1 ? (
              <text key={`l-${d.day}`} x={x(i)} y={H - 12} textAnchor="middle" fontSize="10" fill="#9ca0a8">
                {dayLabel(d.day)}
              </text>
            ) : null
          )}
        </svg>
      </div>

      <div className="adm-chart-legend">
        <span>
          <i style={{ background: "#111318" }} />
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
