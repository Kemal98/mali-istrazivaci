"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { KolekcijaProizvod } from "@/lib/kolekcije/types";
import { useKorpa } from "@/components/korpa/KorpaContext";
import { DodajDugme } from "@/components/korpa/KorpaUi";

// bez toLocaleString: server i browser moraju dati ISTI tekst (inače hydration greška)
const km = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} KM`;

function Zvjezdice({ ocjena, broj }: { ocjena: number; broj: number }) {
  if (!broj) return null;
  return (
    <span className="kol-ocjena" aria-label={`Ocjena ${ocjena} od 5, ${broj} recenzija`}>
      <span className="kol-zvj" aria-hidden="true">
        ★
      </span>
      {ocjena.toFixed(1).replace(".", ",")}
      <span className="kol-ocjena-n">({broj})</span>
    </span>
  );
}

function Oznaka({ p }: { p: KolekcijaProizvod }) {
  if (p.rasprodano) return <span className="kol-oznaka is-rasprodano">Rasprodano</span>;
  if (p.oznaka === "bestseller") return <span className="kol-oznaka is-best">🔥 Najprodavanije</span>;
  if (p.oznaka === "novo") return <span className="kol-oznaka is-novo">Novo</span>;
  return null;
}

function Cijene({ p }: { p: KolekcijaProizvod }) {
  return (
    <div className="kol-cijene">
      {p.redovna ? <s className="kol-stara">{km(p.redovna)}</s> : null}
      <span className="kol-nova">{km(p.cijena)}</span>
    </div>
  );
}

/** Mreža proizvoda kolekcije + brzi pregled (bottom sheet na mobitelu, prozor na desktopu). */
export default function KolekcijaGrid({ proizvodi }: { proizvodi: KolekcijaProizvod[] }) {
  const k = useKorpa();
  const [otvoren, setOtvoren] = useState<KolekcijaProizvod | null>(null);
  const { biljezi, preview } = k;

  function pregled(p: KolekcijaProizvod) {
    setOtvoren(p);
    biljezi("pregled");
    if (!preview && window.fbq) {
      window.fbq("track", "ViewContent", {
        content_name: p.naziv,
        content_ids: [p.id],
        content_type: "product",
        contents: [{ id: p.id, quantity: 1, item_price: p.cijena }],
        value: p.cijena,
        currency: "BAM",
      });
    }
  }

  if (!proizvodi.length) return <p className="kol-prazno">Trenutno nema proizvoda u ovoj kolekciji.</p>;

  return (
    <>
      <div className="kol-grid">
        {proizvodi.map((p, i) => (
          <article
            key={p.id}
            className={`kol-kartica${p.istaknut ? " is-istaknut" : ""}${p.rasprodano ? " is-rasprodano" : ""}`}
          >
            <button type="button" className="kol-kartica-img" onClick={() => pregled(p)} aria-label={`Pogledaj: ${p.naziv}`}>
              {p.slika ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={p.slika}
                  alt={p.naziv}
                  width={400}
                  height={400}
                  loading={i < 4 ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={i < 2 ? "high" : "auto"}
                />
              ) : null}
              {p.slika2 ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="kol-img2" src={p.slika2} alt="" width={400} height={400} loading="lazy" decoding="async" />
              ) : null}
              {p.popust > 0 ? <span className="kol-popust">−{p.popust}%</span> : null}
              <Oznaka p={p} />
            </button>
            <div className="kol-kartica-body">
              <button type="button" className="kol-naziv" onClick={() => pregled(p)}>
                {p.naziv}
              </button>
              {p.korist ? <p className="kol-korist">{p.korist}</p> : null}
              <Zvjezdice ocjena={p.ocjena} broj={p.brojRecenzija} />
              <Cijene p={p} />
              <DodajDugme proizvod={p} />
              <button type="button" className="kol-detalji" onClick={() => pregled(p)}>
                POGLEDAJ DETALJE
              </button>
            </div>
          </article>
        ))}
      </div>
      {otvoren ? <BrziPregled p={otvoren} onClose={() => setOtvoren(null)} /> : null}
    </>
  );
}

function BrziPregled({ p, onClose }: { p: KolekcijaProizvod; onClose: () => void }) {
  const k = useKorpa();
  const [kolicina, setKolicina] = useState(1);
  const [varijanta, setVarijanta] = useState(p.varijante[0] ?? "");
  const [slika, setSlika] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const trakaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // zaključaj skrol iza prozora, a pri zatvaranju kupac ostaje tačno gdje je bio
    const y = window.scrollY;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      window.scrollTo({ top: y });
    };
  }, [onClose]);

  const galerija = p.galerija.length ? p.galerija : p.slika ? [p.slika] : [];

  return (
    <div className="kol-qv-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="kol-qv" role="dialog" aria-modal="true" aria-label={p.naziv}>
        <button ref={closeRef} type="button" className="dawn-modal-close" aria-label="Zatvori" onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        {galerija.length ? (
          <div className="kol-qv-galerija">
            <div
              className="kol-qv-traka"
              ref={trakaRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                setSlika(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
              }}
            >
              {galerija.map((u, i) => (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img key={u} src={u} alt={i === 0 ? p.naziv : ""} width={600} height={600} loading={i === 0 ? "eager" : "lazy"} />
              ))}
            </div>
            {galerija.length > 1 ? (
              <div className="kol-qv-tacke" aria-hidden="true">
                {galerija.map((u, i) => (
                  <button
                    key={u}
                    type="button"
                    tabIndex={-1}
                    className={i === slika ? "is-on" : undefined}
                    onClick={() => trakaRef.current?.scrollTo({ left: i * trakaRef.current.clientWidth, behavior: "smooth" })}
                  />
                ))}
              </div>
            ) : null}
            {p.popust > 0 ? <span className="kol-popust">−{p.popust}%</span> : null}
          </div>
        ) : null}

        <div className="kol-qv-body">
          <h2>{p.naziv}</h2>
          <Zvjezdice ocjena={p.ocjena} broj={p.brojRecenzija} />
          <Cijene p={p} />
          {p.redovna ? <p className="kol-qv-usteda">Ušteda {km(p.redovna - p.cijena)}</p> : null}

          {p.benefiti.length ? (
            <ul className="kol-qv-benefiti">
              {p.benefiti.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : p.korist ? (
            <p className="kol-korist">{p.korist}</p>
          ) : null}

          {p.medij ? (
            p.medij.tip === "video" ? (
              <video className="kol-qv-medij" src={p.medij.url} autoPlay muted loop playsInline preload="metadata" />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="kol-qv-medij" src={p.medij.url} alt="" loading="lazy" />
            )
          ) : null}

          {p.opis ? <p className="kol-qv-opis">{p.opis}</p> : null}

          {p.uKutiji.length ? (
            <div className="kol-qv-kutija">
              <b>📦 U kutiji:</b>
              <ul>
                {p.uKutiji.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {!p.rasprodano ? (
            <div className="kol-qv-izbor">
              {p.varijante.length ? (
                <select value={varijanta} onChange={(e) => setVarijanta(e.target.value)} aria-label="Varijanta">
                  {p.varijante.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="dawn-qty" role="group" aria-label="Količina">
                <button type="button" onClick={() => setKolicina((q) => Math.max(1, q - 1))} aria-label="Smanji količinu">
                  −
                </button>
                <span className="dawn-qty-val">{kolicina}</span>
                <button type="button" onClick={() => setKolicina((q) => Math.min(20, q + 1))} aria-label="Povećaj količinu">
                  +
                </button>
              </div>
            </div>
          ) : null}

          <div className="kol-qv-sticky">
            <DodajDugme proizvod={p} kolicina={kolicina} varijanta={varijanta} onDodano={onClose} />
          </div>
          <Link href={`${k.adresa}/${p.slug}`} className="kol-qv-link">
            Pogledaj cijelu stranicu proizvoda →
          </Link>
        </div>
      </div>
    </div>
  );
}
