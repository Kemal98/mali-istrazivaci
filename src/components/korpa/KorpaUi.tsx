"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getAttribution } from "@/lib/orders/attribution";
import { markHvalaPurchaseAllowed, newIdempotencyKey } from "@/lib/orders/submit";
import { DOSTAVA_KORPA, type AkcijaProizvod } from "@/lib/akcije/types";
import { useKorpa } from "./KorpaContext";

const km = (n: number) => `${Math.round(n * 100) / 100} KM`;

/** Traka "← Nazad na akciju" ispod headera, na stranici proizvoda unutar akcije. */
export function KorpaNazad() {
  const k = useKorpa();
  return (
    <div className="korpa-nazad">
      <Link href={`/akcija/${k.akcijaSlug}`}>← Nazad na: {k.akcijaNaslov}</Link>
    </div>
  );
}

/** Dugme "DODAJ U KORPU" za karticu na listi akcije. */
export function DodajDugme({ proizvod }: { proizvod: AkcijaProizvod }) {
  const k = useKorpa();
  if (proizvod.rasprodano) {
    return (
      <button type="button" className="korpa-dodaj" disabled>
        RASPRODANO
      </button>
    );
  }
  return (
    <button type="button" className="korpa-dodaj" onClick={() => k.dodaj(proizvod)}>
      DODAJ U KORPU
    </button>
  );
}

/**
 * Fiksna traka na dnu: na stranici proizvoda "DODAJ U KORPU" + korpa,
 * na listi samo korpa (kad u njoj nešto ima).
 */
export function KorpaBar({ proizvod = null }: { proizvod?: AkcijaProizvod | null }) {
  const k = useKorpa();
  if (!proizvod && k.broj === 0) return null;
  return (
    <div className="korpa-bar">
      {proizvod ? (
        <button
          type="button"
          className="korpa-bar-dodaj"
          disabled={proizvod.rasprodano}
          onClick={() => k.dodaj(proizvod)}
        >
          {proizvod.rasprodano ? "RASPRODANO" : "DODAJ U KORPU"}
        </button>
      ) : null}
      {k.broj > 0 ? (
        <button type="button" className="korpa-bar-korpa" onClick={() => k.setOtvorena(true)}>
          <span className="korpa-bar-ico" aria-hidden="true">🛒</span>
          <span className="korpa-bar-txt">
            {k.broj} {k.broj % 10 === 1 && k.broj % 100 !== 11 ? "proizvod" : "proizvoda"} · <b>{km(k.zbir)}</b>
          </span>
          <span className="korpa-bar-cta">NARUČI →</span>
        </button>
      ) : null}
    </div>
  );
}

/** Kratka poruka nakon dodavanja, s izborom: nastavi kupovinu ili naruči. */
export function DodanoPoruka({ naProizvodu = false }: { naProizvodu?: boolean }) {
  const k = useKorpa();
  useEffect(() => {
    if (!k.dodano) return;
    const t = setTimeout(() => k.setDodano(""), 6000);
    return () => clearTimeout(t);
  }, [k.dodano, k]);
  if (!k.dodano) return null;
  return (
    <div className="korpa-dodano" role="status">
      <p>
        ✓ Dodano u korpu: <b>{k.dodano}</b>
      </p>
      <div className="korpa-dodano-btns">
        {naProizvodu ? (
          <Link href={`/akcija/${k.akcijaSlug}`} className="korpa-dodano-nastavi" onClick={() => k.setDodano("")}>
            Pogledaj ostale proizvode
          </Link>
        ) : (
          <button type="button" className="korpa-dodano-nastavi" onClick={() => k.setDodano("")}>
            Nastavi kupovinu
          </button>
        )}
        <button
          type="button"
          className="korpa-dodano-naruci"
          onClick={() => {
            k.setDodano("");
            k.setOtvorena(true);
          }}
        >
          Naruči
        </button>
      </div>
    </div>
  );
}

/** Korpa + forma za narudžbu u jednom prozoru (isti izgled kao postojeći checkout modal). */
export function KorpaModal() {
  const k = useKorpa();
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const keyRef = useRef("");
  const initFired = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const trebaGodine = k.stavke.some((s) => s.trazitiGodine);
  const ukupno = Math.round((k.zbir + DOSTAVA_KORPA) * 100) / 100;

  useEffect(() => {
    if (!k.otvorena) return;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && k.setOtvorena(false);
    window.addEventListener("keydown", onKey);
    if (!initFired.current && k.stavke.length && window.fbq) {
      initFired.current = true;
      window.fbq("track", "InitiateCheckout", {
        content_ids: k.stavke.map((s) => s.productId),
        content_type: "product",
        num_items: k.broj,
        value: ukupno,
        currency: "BAM",
      });
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k.otvorena]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!k.stavke.length) return;
    const f = new FormData(e.currentTarget);
    setSubmitting(true);
    setError("");
    if (!keyRef.current) keyRef.current = newIdempotencyKey();
    const nazivLead = k.stavke.map((s) => s.naziv).join(", ");
    if (window.fbq) {
      window.fbq("track", "Lead", { content_name: nazivLead, value: ukupno, currency: "BAM" });
    }
    try {
      const res = await fetch("/api/orders/korpa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: keyRef.current,
          akcijaSlug: k.akcijaSlug,
          customerName: `${f.get("ime") || ""} ${f.get("prezime") || ""}`.trim(),
          phone: String(f.get("tel") || ""),
          address: String(f.get("adresa") || ""),
          city: String(f.get("grad") || ""),
          godine: String(f.get("godine") || ""),
          honeypot: String(f.get("website") || ""),
          stavke: k.stavke.map((s) => ({ productId: s.productId, kolicina: s.kolicina, varijanta: s.varijanta })),
          attribution: getAttribution(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        ukupno?: number;
        nazivi?: string[];
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Greška, pokušaj ponovo ili nam piši na mail.");
        setSubmitting(false);
        return;
      }
      markHvalaPurchaseAllowed();
      const nazivi = (data.nazivi ?? k.stavke.map((s) => s.naziv)).join(", ");
      k.isprazni();
      router.push(`/hvala?proizvod=${encodeURIComponent(nazivi)}&value=${data.ukupno ?? ukupno}`);
    } catch {
      setError("Nema veze sa internetom. Pokušajte ponovo.");
      setSubmitting(false);
    }
  }

  if (!k.otvorena) return null;

  return (
    <div className="dawn-modal-backdrop" onClick={(e) => e.target === e.currentTarget && k.setOtvorena(false)}>
      <div className="dawn-modal korpa-modal" role="dialog" aria-modal="true" aria-label="Tvoja korpa">
        <button ref={closeRef} type="button" className="dawn-modal-close" aria-label="Zatvori" onClick={() => k.setOtvorena(false)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <h2 className="korpa-naslov">Tvoja korpa</h2>

        {k.stavke.length === 0 ? (
          <p className="korpa-prazna">
            Korpa je prazna.{" "}
            <Link href={`/akcija/${k.akcijaSlug}`} onClick={() => k.setOtvorena(false)}>
              Pogledaj proizvode
            </Link>
          </p>
        ) : (
          <>
            <ul className="korpa-stavke">
              {k.stavke.map((s) => (
                <li key={s.key}>
                  {s.slika ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={s.slika} alt="" />
                  ) : (
                    <span className="korpa-img-ph" aria-hidden="true" />
                  )}
                  <div className="korpa-stavka-info">
                    <b>{s.naziv}</b>
                    {s.varijante.length ? (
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
                    <div className="korpa-stavka-red">
                      <div className="dawn-qty" role="group" aria-label={`Količina: ${s.naziv}`}>
                        <button type="button" onClick={() => k.promijeniKolicinu(s.key, s.kolicina - 1)} aria-label="Smanji količinu">
                          −
                        </button>
                        <span className="dawn-qty-val">{s.kolicina}</span>
                        <button type="button" onClick={() => k.promijeniKolicinu(s.key, s.kolicina + 1)} aria-label="Povećaj količinu">
                          +
                        </button>
                      </div>
                      <span className="korpa-stavka-cijena">{km(s.cijena * s.kolicina)}</span>
                    </div>
                  </div>
                  <button type="button" className="korpa-ukloni" onClick={() => k.ukloni(s.key)} aria-label={`Ukloni ${s.naziv}`}>
                    ×
                  </button>
                </li>
              ))}
            </ul>

            <Link href={`/akcija/${k.akcijaSlug}`} className="korpa-jos" onClick={() => k.setOtvorena(false)}>
              + Dodaj još proizvoda
            </Link>

            <div className="korpa-zbir">
              <div>
                <span>Proizvodi</span>
                <span>{km(k.zbir)}</span>
              </div>
              <div>
                <span>Kurirska dostava (jednom za sve)</span>
                <span>{km(DOSTAVA_KORPA)}</span>
              </div>
              <div className="korpa-zbir-ukupno">
                <span>Ukupno, plaćaš pri preuzimanju</span>
                <span>{km(ukupno)}</span>
              </div>
            </div>

            <form onSubmit={submit} className="dawn-checkout-fields">
              <input type="text" name="website" tabIndex={-1} autoComplete="off" className="korpa-hp" aria-hidden="true" />
              <div className="dawn-field-row">
                <div className="dawn-field">
                  <label htmlFor="k-ime">Ime *</label>
                  <input type="text" id="k-ime" name="ime" required placeholder="Amina" />
                </div>
                <div className="dawn-field">
                  <label htmlFor="k-prezime">Prezime *</label>
                  <input type="text" id="k-prezime" name="prezime" required placeholder="Hodžić" />
                </div>
              </div>
              <div className="dawn-field">
                <label htmlFor="k-tel">Broj telefona *</label>
                <input type="tel" id="k-tel" name="tel" required placeholder="npr. 061 123 456" />
              </div>
              <div className="dawn-field">
                <label htmlFor="k-adresa">Ulica i broj *</label>
                <input type="text" id="k-adresa" name="adresa" required placeholder="Titova 15" />
              </div>
              <div className="dawn-field">
                <label htmlFor="k-grad">Mjesto *</label>
                <input type="text" id="k-grad" name="grad" required placeholder="Sarajevo" />
              </div>
              {trebaGodine ? (
                <div className="dawn-field">
                  <label htmlFor="k-godine">Godine vašeg mališana *</label>
                  <input type="number" id="k-godine" name="godine" min={0} max={18} required placeholder="npr. 3" />
                </div>
              ) : null}

              <button type="submit" className="dawn-btn-black" disabled={submitting}>
                {submitting ? "Šaljem…" : `NARUČI (${km(ukupno)}) →`}
              </button>
              {error ? <p className="dawn-checkout-error">{error}</p> : null}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
