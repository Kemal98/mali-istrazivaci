"use client";

import { useState } from "react";

// Stvarna igrica "spoji voće s brojem" — port istoimene igre sa probne
// statične stranice (klik umjesto povlačenja prstom/mišem, isti ishod:
// odaberi voće pa odgovarajući broj, pogodak se trajno poveže linijom).
const FRUITS: { naziv: string; broj: number; boja: string; svg: string }[] = [
  {
    naziv: "Dvije kriške lubenice",
    broj: 2,
    boja: "#ed5164",
    svg: `<path d="M-17-6A17 17 0 0 0 17-6Z" fill="#339554"/><path d="M-14-6A14 14 0 0 0 14-6Z" fill="#fff291"/><path d="M-12-6A12 12 0 0 0 12-6Z" fill="#ff5162"/><path d="M-7-3l1 2m6-1v3m6-2 1-2" stroke-width="1.7" stroke="#682345"/>`,
  },
  {
    naziv: "Četiri jabuke",
    broj: 4,
    boja: "#369c56",
    svg: `<path d="M0-6q9-5 12 3T8 10Q5 13 0 11q-8 4-11-6t2-12q3-2 9 1" fill="#e9453d"/><path d="M0-4q1-6-2-9" stroke="#803b1e" stroke-width="2"/><path d="M0-8q2-9 9-5-1 6-9 5" fill="#38964a"/><path d="M-8 1q0-4 3-4" fill="none" stroke="white" stroke-width="2"/>`,
  },
  {
    naziv: "Pet krušaka",
    broj: 5,
    boja: "#d89b0c",
    svg: `<path d="M-5-7q5-6 10 0C5 0 12 1 10 7Q9 13 0 12T-10 6C-11 1-5-1-5-7" fill="#ffc429"/><path d="M0-9l2-5" stroke="#813d25" stroke-width="2"/><path d="M1-10Q-8-9-8-15Q-3-17 1-10" fill="#418e31"/><circle cx="-5" cy="4" r="2" fill="#ffe986"/>`,
  },
  {
    naziv: "Šest kriški narandže",
    broj: 6,
    boja: "#fb7914",
    svg: `<circle r="12" fill="#ff8c16"/><circle r="9.5" stroke="#ffe397" stroke-width="1.8" fill="#ffaf22"/><path stroke="#fff3b4" stroke-width="1.3" d="M-9 0h18M0-9V9M-6-6 6 6M-6 6 6-6"/>`,
  },
];
const ROWS: [number, number][][] = [
  [[30, 31], [75, 31]],
  [[36, 15], [68, 15], [36, 46], [68, 46]],
  [[19, 16], [52, 16], [85, 16], [36, 47], [68, 47]],
  [[19, 15], [52, 15], [85, 15], [19, 46], [52, 46], [85, 46]],
];
const SEQ = [6, 2, 4, 5];
const y = (i: number) => 12.5 + 25 * i;

type Sel = { kind: "fruit" | "broj"; n: number } | null;

export default function FruitNumberGame() {
  const [solved, setSolved] = useState<number[]>([]);
  const [sel, setSel] = useState<Sel>(null);
  const [status, setStatus] = useState("Izaberi voće i broj.");

  function pick(kind: "fruit" | "broj", n: number) {
    if (solved.includes(n)) return;
    if (!sel || sel.kind === kind) {
      setSel({ kind, n });
      setStatus(kind === "fruit" ? "Sad izaberi broj." : "Sad izaberi voće.");
      return;
    }
    if (sel.n !== n) {
      setStatus("Probaj ponovo. Prebroj voće.");
      setSel(null);
      return;
    }
    const next = [...solved, n];
    setSolved(next);
    setSel(null);
    setStatus(next.length === FRUITS.length ? "Bravo! Svi parovi su spojeni." : "Tačno! Pronađi još jedan par.");
  }

  function clear() {
    setSolved([]);
    setSel(null);
    setStatus("Izaberi voće i broj.");
  }

  return (
    <section className="dawn-story">
      <div className="dawn-col">
        <div
          style={{
            background: "linear-gradient(138deg,#bae5fa,#7ec6f1)",
            borderRadius: 18,
            padding: "20px 17px",
          }}
        >
          <div
            style={{
              borderRadius: "6px 15px 15px 6px",
              padding: "13px 18px",
              background: "#fffef9",
              boxShadow: "0 3px #deecf2,0 5px #fff,0 10px 20px #09496920",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 700,
                color: "#17436a",
                fontSize: 16,
                borderBottom: "1px solid #d7e6e9",
                paddingBottom: 8,
              }}
            >
              <strong>Spoji parove</strong>
              <output>{solved.length} od {FRUITS.length}</output>
            </div>

            <div
              role="group"
              aria-label="Spoji voće i brojeve. Odaberi voće, zatim odgovarajući broj."
              style={{
                position: "relative",
                height: "clamp(265px,23vw,320px)",
                display: "flex",
                justifyContent: "space-between",
              }}
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
                style={{ position: "absolute", width: "100%", height: "100%", inset: 0, pointerEvents: "none" }}
              >
                <g>
                  {FRUITS.map((f, i) => (
                    <path
                      key={f.broj}
                      d={`M34 ${y(i)}L80 ${y(SEQ.indexOf(f.broj))}`}
                      stroke="#c6ced8"
                      strokeWidth={3}
                      strokeDasharray="2 7"
                      fill="none"
                    />
                  ))}
                </g>
                <g>
                  {FRUITS.map(
                    (f, i) =>
                      solved.includes(f.broj) && (
                        <path
                          key={f.broj}
                          d={`M34 ${y(i)}L80 ${y(SEQ.indexOf(f.broj))}`}
                          stroke={f.boja}
                          strokeWidth={5}
                          fill="none"
                        />
                      )
                  )}
                </g>
              </svg>

              <div style={{ display: "grid", gridTemplateRows: "repeat(4,1fr)", width: "34%", zIndex: 1 }}>
                {FRUITS.map((f, i) => {
                  const isSolved = solved.includes(f.broj);
                  const isSel = sel?.kind === "fruit" && sel.n === f.broj;
                  return (
                    <button
                      key={f.broj}
                      type="button"
                      aria-label={f.naziv}
                      aria-pressed={isSel}
                      disabled={isSolved}
                      onClick={() => pick("fruit", f.broj)}
                      style={{
                        position: "relative",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 13,
                        border: "none",
                        cursor: isSolved ? "default" : "pointer",
                        background: isSel ? "#ffeecf" : "transparent",
                        opacity: isSolved ? 1 : undefined,
                      }}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 104 62"
                        style={{ width: "92%", height: 60, maxWidth: 113, pointerEvents: "none" }}
                        dangerouslySetInnerHTML={{
                          __html: ROWS[i]
                            .map(([x, yy]) => `<g transform="translate(${x} ${yy})">${f.svg}</g>`)
                            .join(""),
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "grid", gridTemplateRows: "repeat(4,1fr)", width: "20%", zIndex: 1 }}>
                {SEQ.map((n) => {
                  const f = FRUITS.find((ff) => ff.broj === n)!;
                  const isSolved = solved.includes(n);
                  const isSel = sel?.kind === "broj" && sel.n === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={isSel}
                      disabled={isSolved}
                      onClick={() => pick("broj", n)}
                      style={{
                        border: "none",
                        borderRadius: 13,
                        cursor: isSolved ? "default" : "pointer",
                        background: isSel ? "#ffeecf" : "transparent",
                        color: isSolved ? f.boja : "#146d9a",
                        fontSize: 36,
                        fontWeight: 900,
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 50,
                borderTop: "1px solid #d7e6e9",
                gap: 6,
                textAlign: "left",
                fontSize: 14,
                paddingTop: 8,
              }}
            >
              <span role="status">{status}</span>
              <button
                type="button"
                onClick={clear}
                style={{ padding: "7px 15px", borderRadius: 12, background: "#e2f3fe", color: "#035a88", border: "none", cursor: "pointer" }}
              >
                Obriši
              </button>
            </div>
          </div>
        </div>
        <p className="dawn-story-small" style={{ textAlign: "center", marginTop: 8 }}>
          Primjer zadatka iz knjige
        </p>
      </div>
    </section>
  );
}
