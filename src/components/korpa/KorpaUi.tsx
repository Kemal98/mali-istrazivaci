"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getAttribution } from "@/lib/orders/attribution";
import { hvalaUrl, markHvalaPurchaseAllowed, newIdempotencyKey, type MetaPurchase } from "@/lib/orders/submit";
import type { KolekcijaProizvod } from "@/lib/kolekcije/types";
import { useKorpa, type ServerProvjera } from "./KorpaContext";

// bez toLocaleString: server i browser moraju dati ISTI tekst (inače hydration greška)
const km = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} KM`;
const proizvoda = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "proizvod" : "proizvoda");

/** Traka "← Nazad na kolekciju" ispod headera, na stranici proizvoda unutar kolekcije. */
export function KorpaNazad() {
  const k = useKorpa();
  return (
    <div className="korpa-nazad">
      <Link href={k.adresa}>← Nazad na: {k.kolekcija.naslov}</Link>
    </div>
  );
}

/** Dugme "DODAJ U KORPU" za karticu i brzi pregled. */
export function DodajDugme({
  proizvod,
  kolicina = 1,
  varijanta,
  className = "korpa-dodaj",
  onDodano,
}: {
  proizvod: KolekcijaProizvod;
  kolicina?: number;
  varijanta?: string;
  className?: string;
  onDodano?: () => void;
}) {
  const k = useKorpa();
  if (proizvod.rasprodano) {
    return (
      <button type="button" className={className} disabled>
        RASPRODANO
      </button>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        k.dodaj(proizvod, kolicina, varijanta);
        onDodano?.();
      }}
    >
      DODAJ U KORPU
    </button>
  );
}

/**
 * Fiksna traka na dnu: "🛒 3 proizvoda | 53 KM | POGLEDAJ KORPU".
 * Na stranici proizvoda još i "DODAJ U KORPU". Ništa ne preusmjerava
 * samo od sebe — kupac sam bira kad otvara korpu.
 */
export function KorpaBar({ proizvod = null }: { proizvod?: KolekcijaProizvod | null }) {
  const k = useKorpa();
  if (!proizvod && k.broj === 0) return null;
  return (
    <div className="korpa-bar">
      {proizvod ? (
        <button type="button" className="korpa-bar-dodaj" disabled={proizvod.rasprodano} onClick={() => k.dodaj(proizvod)}>
          {proizvod.rasprodano ? "RASPRODANO" : "DODAJ U KORPU"}
        </button>
      ) : null}
      {k.broj > 0 ? (
        <button type="button" className="korpa-bar-korpa" onClick={() => k.otvori()}>
          <span className="korpa-bar-ico" aria-hidden="true">
            🛒
          </span>
          <span className="korpa-bar-txt">
            {k.broj} {proizvoda(k.broj)} <span aria-hidden="true">|</span> <b>{km(k.proizvodi)}</b>
          </span>
          <span className="korpa-bar-cta">POGLEDAJ KORPU</span>
        </button>
      ) : null}
    </div>
  );
}

/** Kratka poruka nakon dodavanja, s izborom: nastavi kupovinu ili pogledaj korpu. */
export function DodanoPoruka({ naProizvodu = false }: { naProizvodu?: boolean }) {
  const k = useKorpa();
  const { dodano, setDodano } = k;
  useEffect(() => {
    if (!dodano) return;
    const t = setTimeout(() => setDodano(""), 5000);
    return () => clearTimeout(t);
  }, [dodano, setDodano]);
  if (!dodano) return null;
  return (
    <div className="korpa-dodano" role="status">
      <p>
        ✓ Dodano u korpu: <b>{dodano}</b>
      </p>
      <div className="korpa-dodano-btns">
        {naProizvodu ? (
          <Link href={k.adresa} className="korpa-dodano-nastavi" onClick={() => setDodano("")}>
            Pogledaj ostale proizvode
          </Link>
        ) : (
          <button type="button" className="korpa-dodano-nastavi" onClick={() => setDodano("")}>
            Nastavi kupovinu
          </button>
        )}
        <button
          type="button"
          className="korpa-dodano-naruci"
          onClick={() => {
            setDodano("");
            k.otvori();
          }}
        >
          Pogledaj korpu
        </button>
      </div>
    </div>
  );
}

/** Traka do besplatne dostave — samo kad je admin uključi (Kolekcije → Postavke korpe). */
function BesplatnaDostava() {
  const k = useKorpa();
  if (k.doBesplatne === null || !k.postavke.prikaziIndikator || !k.broj) return null;
  const prag = k.postavke.pragBesplatne;
  const posto = Math.min(100, Math.round((k.proizvodi / prag) * 100));
  return (
    <div className={`korpa-besplatna${k.doBesplatne === 0 ? " is-ok" : ""}`}>
      <p>
        {k.doBesplatne === 0 ? (
          <>🎉 Čestitamo! Ostvarili ste besplatnu dostavu.</>
        ) : (
          <>
            Još samo <b>{km(k.doBesplatne)}</b> do besplatne dostave!
          </>
        )}
      </p>
      <div className="korpa-besplatna-bar" role="progressbar" aria-valuenow={posto} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${posto}%` }} />
      </div>
    </div>
  );
}

/** Do 3 preporuke iz iste kolekcije (koje nisu već u korpi), dodavanje jednim klikom. */
function Preporuke() {
  const k = useKorpa();
  if (!k.postavke.prikaziPreporuke) return null;
  const uKorpi = new Set(k.stavke.map((s) => s.productId));
  const lista = k.preporuke.filter((p) => !uKorpi.has(p.id) && !p.rasprodano).slice(0, 3);
  if (!lista.length) return null;
  return (
    <div className="korpa-preporuke">
      <p className="korpa-preporuke-naslov">Kupci uz ovo često uzmu i:</p>
      <ul>
        {lista.map((p) => (
          <li key={p.id}>
            {p.slika ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={p.slika} alt="" width={56} height={56} />
            ) : (
              <span className="korpa-img-ph" aria-hidden="true" />
            )}
            <div>
              <b>{p.naziv}</b>
              <span>
                {p.redovna ? <s>{km(p.redovna)}</s> : null} {km(p.cijena)}
              </span>
            </div>
            <button type="button" onClick={() => k.dodaj(p)} aria-label={`Dodaj ${p.naziv} u korpu`}>
              + Dodaj
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Zbir({ zaCheckout = false }: { zaCheckout?: boolean }) {
  const k = useKorpa();
  return (
    <div className="korpa-zbir">
      <div>
        <span>Proizvodi</span>
        <span>{km(k.proizvodi)}</span>
      </div>
      {k.usteda > 0 ? (
        <div className="korpa-zbir-usteda">
          <span>Tvoja ušteda (u odnosu na redovne cijene)</span>
          <span>{km(k.usteda)}</span>
        </div>
      ) : null}
      <div>
        <span>{zaCheckout ? "Dostava" : "Dostava (jednom za cijelu narudžbu)"}</span>
        <span>{k.dostava === 0 ? "BESPLATNA" : km(k.dostava)}</span>
      </div>
      <div className="korpa-zbir-ukupno">
        <span>{zaCheckout ? "UKUPNO" : "Ukupno, plaćaš pri preuzimanju"}</span>
        <span>{km(k.ukupno)}</span>
      </div>
    </div>
  );
}

/**
 * Korpa u dva koraka u istom prozoru: 1) korpa (količine, ukloni,
 * preporuke, ušteda), 2) narudžba (kratki pregled + postojeća forma).
 * `naListi` = otvorena na listi kolekcije ("Nastavi kupovinu" samo
 * zatvori prozor), inače vodi nazad na kolekciju.
 */
export function KorpaModal({ naListi = false }: { naListi?: boolean }) {
  const k = useKorpa();
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const keyRef = useRef("");
  const initFired = useRef(false);
  const slanje = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const aktivne = k.stavke.filter((s) => !s.nedostupno);
  const nedostupne = k.stavke.length - aktivne.length;
  const trebaGodine = aktivne.some((s) => s.trazitiGodine);
  const { otvorena, zatvori, korak } = k;

  useEffect(() => {
    if (!otvorena) return;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && zatvori();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [otvorena, zatvori]);

  // InitiateCheckout jednom — kad kupac pređe na korak narudžbe (ne na svako otvaranje korpe)
  useEffect(() => {
    if (!otvorena || korak !== "checkout" || initFired.current || !aktivne.length) return;
    initFired.current = true;
    k.biljezi("checkout");
    if (!k.preview && window.fbq) {
      window.fbq("track", "InitiateCheckout", {
        content_ids: aktivne.map((s) => s.productId),
        content_type: "product",
        contents: aktivne.map((s) => ({ id: s.productId, quantity: s.kolicina, item_price: s.cijena })),
        num_items: k.broj,
        value: k.ukupno,
        currency: "BAM",
      });
    }
  }, [otvorena, korak, aktivne, k]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!aktivne.length || slanje.current) return;
    if (k.preview) {
      setError("Ovo je admin pregled — narudžba se ne šalje.");
      return;
    }
    slanje.current = true;
    const f = new FormData(e.currentTarget);
    setSubmitting(true);
    setError("");
    if (!keyRef.current) keyRef.current = newIdempotencyKey();
    if (window.fbq) {
      window.fbq("track", "Lead", {
        content_name: aktivne.map((s) => s.naziv).join(", "),
        value: k.ukupno,
        currency: "BAM",
      });
    }
    try {
      const res = await fetch("/api/orders/korpa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: keyRef.current,
          kolekcija: k.kolekcija.slug,
          customerName: `${f.get("ime") || ""} ${f.get("prezime") || ""}`.trim(),
          phone: String(f.get("tel") || ""),
          address: String(f.get("adresa") || ""),
          city: String(f.get("grad") || ""),
          godine: String(f.get("godine") || ""),
          honeypot: String(f.get("website") || ""),
          stavke: aktivne.map((s) => ({
            productId: s.productId,
            kolekcija: s.kolekcija,
            kolicina: s.kolicina,
            varijanta: s.varijanta,
          })),
          ocekivanoUkupno: k.ukupno,
          attribution: getAttribution(),
          metaCapi: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        ukupno?: number;
        nazivi?: string[];
        purchase?: MetaPurchase;
        provjera?: ServerProvjera;
      };
      if (!res.ok || !data.ok) {
        // cijena/dostupnost se promijenila: osvježi korpu i vrati kupca na pregled
        if (res.status === 409 && data.provjera) {
          await k.osvjezi(data.provjera);
          k.setKorak("korpa");
        }
        setError(data.error || "Greška, pokušaj ponovo ili nam piši na mail.");
        setSubmitting(false);
        slanje.current = false;
        return;
      }
      markHvalaPurchaseAllowed();
      const nazivi = (data.nazivi ?? aktivne.map((s) => s.naziv)).join(", ");
      k.isprazni();
      router.push(
        data.purchase
          ? hvalaUrl(nazivi, data.purchase)
          : `/hvala?proizvod=${encodeURIComponent(nazivi)}&value=${data.ukupno ?? k.ukupno}`
      );
    } catch {
      setError("Nema veze sa internetom. Korpa je sačuvana — pokušajte ponovo.");
      setSubmitting(false);
      slanje.current = false;
    }
  }

  if (!otvorena) return null;

  const nastavi = naListi ? (
    <button type="button" className="korpa-jos" onClick={zatvori}>
      ← Nastavi kupovinu
    </button>
  ) : (
    <Link href={k.adresa} className="korpa-jos" onClick={zatvori}>
      ← Nastavi kupovinu
    </Link>
  );

  return (
    <div className="dawn-modal-backdrop" onClick={(e) => e.target === e.currentTarget && zatvori()}>
      <div className="dawn-modal korpa-modal" role="dialog" aria-modal="true" aria-label="Tvoja korpa">
        <button ref={closeRef} type="button" className="dawn-modal-close" aria-label="Zatvori" onClick={zatvori}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        {korak === "checkout" && aktivne.length ? (
          <>
            <button type="button" className="korpa-nazad-korak" onClick={() => k.setKorak("korpa")}>
              ← Nazad na korpu
            </button>
            <h2 className="korpa-naslov">Završi narudžbu</h2>
            <ul className="korpa-pregled">
              {aktivne.map((s) => (
                <li key={s.key}>
                  <span>
                    {s.naziv}
                    {s.varijanta ? ` (${s.varijanta})` : ""} <i>x{s.kolicina}</i>
                  </span>
                  <span>{km(s.cijena * s.kolicina)}</span>
                </li>
              ))}
            </ul>
            <Zbir zaCheckout />
            <p className="korpa-placanje">💵 Plaćanje pouzećem — plaćaš kuriru kad preuzmeš paket.</p>

            <form onSubmit={submit} className="dawn-checkout-fields">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="korpa-hp" aria-hidden="true" />
              <div className="dawn-field-row">
                <div className="dawn-field">
                  <label htmlFor="k-ime">Ime *</label>
                  <input type="text" id="k-ime" name="ime" required autoComplete="given-name" placeholder="Amina" />
                </div>
                <div className="dawn-field">
                  <label htmlFor="k-prezime">Prezime *</label>
                  <input type="text" id="k-prezime" name="prezime" required autoComplete="family-name" placeholder="Hodžić" />
                </div>
              </div>
              <div className="dawn-field">
                <label htmlFor="k-tel">Broj telefona *</label>
                <input type="tel" id="k-tel" name="tel" required autoComplete="tel" placeholder="npr. 061 123 456" />
              </div>
              <div className="dawn-field">
                <label htmlFor="k-adresa">Ulica i broj *</label>
                <input type="text" id="k-adresa" name="adresa" required autoComplete="street-address" placeholder="Titova 15" />
              </div>
              <div className="dawn-field">
                <label htmlFor="k-grad">Mjesto *</label>
                <input type="text" id="k-grad" name="grad" required autoComplete="address-level2" placeholder="Sarajevo" />
              </div>
              {trebaGodine ? (
                <div className="dawn-field">
                  <label htmlFor="k-godine">Godine vašeg mališana *</label>
                  <input type="number" id="k-godine" name="godine" min={0} max={18} required placeholder="npr. 3" />
                </div>
              ) : null}

              <button type="submit" className="dawn-btn-black korpa-potvrdi" disabled={submitting}>
                {submitting ? "Šaljem…" : `POTVRDI NARUDŽBU – ${km(k.ukupno)}`}
              </button>
              {error ? <p className="dawn-checkout-error">{error}</p> : null}
            </form>
          </>
        ) : (
          <>
            <h2 className="korpa-naslov">Tvoja korpa</h2>

            {k.stavke.length === 0 ? (
              <p className="korpa-prazna">
                Korpa je prazna.{" "}
                {naListi ? (
                  <button type="button" className="korpa-link" onClick={zatvori}>
                    Pogledaj proizvode
                  </button>
                ) : (
                  <Link href={k.adresa} onClick={zatvori}>
                    Pogledaj proizvode
                  </Link>
                )}
              </p>
            ) : (
              <>
                <BesplatnaDostava />
                <ul className="korpa-stavke">
                  {k.stavke.map((s) => (
                    <li key={s.key} className={s.nedostupno ? "is-nedostupno" : undefined}>
                      {s.slika ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={s.slika} alt="" width={64} height={64} />
                      ) : (
                        <span className="korpa-img-ph" aria-hidden="true" />
                      )}
                      <div className="korpa-stavka-info">
                        <b>{s.naziv}</b>
                        {s.nedostupno ? <span className="korpa-nedostupno">{s.nedostupno}</span> : null}
                        {!s.nedostupno && s.varijante.length > 1 ? (
                          <select
                            value={s.varijanta}
                            onChange={(e) => k.promijeniVarijantu(s.key, e.target.value)}
                            aria-label={`Varijanta: ${s.naziv}`}
                          >
                            {s.varijante.map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        {!s.nedostupno ? (
                          <div className="korpa-stavka-red">
                            <div className="dawn-qty" role="group" aria-label={`Količina: ${s.naziv}`}>
                              <button
                                type="button"
                                onClick={() => k.promijeniKolicinu(s.key, s.kolicina - 1)}
                                aria-label="Smanji količinu"
                              >
                                −
                              </button>
                              <span className="dawn-qty-val">{s.kolicina}</span>
                              <button
                                type="button"
                                onClick={() => k.promijeniKolicinu(s.key, s.kolicina + 1)}
                                aria-label="Povećaj količinu"
                              >
                                +
                              </button>
                            </div>
                            <span className="korpa-stavka-cijena">
                              {s.redovna ? <s>{km(s.redovna * s.kolicina)}</s> : null}
                              {km(s.cijena * s.kolicina)}
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <button type="button" className="korpa-ukloni" onClick={() => k.ukloni(s.key)} aria-label={`Ukloni ${s.naziv}`}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>

                {nedostupne ? (
                  <p className="korpa-upozorenje">
                    {nedostupne === 1
                      ? "Jedan proizvod više nije dostupan i neće biti naručen."
                      : "Neki proizvodi više nisu dostupni i neće biti naručeni."}
                  </p>
                ) : null}

                <Preporuke />
                {aktivne.length ? <Zbir /> : null}
                {error ? <p className="dawn-checkout-error">{error}</p> : null}

                <div className="korpa-akcije">
                  {aktivne.length ? (
                    <button
                      type="button"
                      className="dawn-btn-black"
                      onClick={() => {
                        setError("");
                        k.setKorak("checkout");
                      }}
                    >
                      NARUČI – {km(k.ukupno)} →
                    </button>
                  ) : null}
                  {nastavi}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
