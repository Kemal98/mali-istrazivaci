"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { hvalaUrl, markHvalaPurchaseAllowed, newIdempotencyKey, submitOrder } from "@/lib/orders/submit";
import { useDawnQty } from "@/components/DawnQtyContext";
import { useBookCheckoutModal } from "@/components/BookCheckoutModalContext";
import { useBundle } from "@/components/BundleContext";
import { useVariant } from "@/components/VariantContext";
import type { ProductBundle, ProductVariant, ResolvedUpsell } from "@/lib/cms/types";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

// GENERIČKI checkout za CMS proizvode.
//
// VAŽNO: mehanika je 1:1 ista kao postojeći RattleCheckout —
// isti <span id="naruci"> anchor (PixelEvents sluša klik na a[href="#naruci"]),
// isti fbq "Lead" event i isti redirect na /hvala. Ne pravi se paralelni
// checkout. Narudžba ide na /api/orders (baza + Google Sheet), a ne više
// direktno u Sheet iz browsera.
export default function CmsCheckout({
  naziv,
  cijena,
  slika,
  podnaslov,
  staraCijena,
  productId,
  paketi = [],
  upsell = null,
  varijante = [],
  trazitiGodine = false,
}: {
  naziv: string;
  cijena: number;
  slika?: string;
  podnaslov?: string;
  staraCijena?: number | null;
  productId?: string | null;
  /** Paketna ponuda — kad ima stavki, zamjenjuje birač količine (vidi BundleContext). */
  paketi?: ProductBundle[];
  /** Cross-sell checkbox "Dodaj i X za +Y KM" — null = ne prikazuje se ništa, kao do sad. */
  upsell?: ResolvedUpsell | null;
  /** Varijante (npr. "Za dječaka"/"Za djevojčicu") — kupac bira OVDJE, u formi, prije slanja narudžbe. */
  varijante?: ProductVariant[];
  /** Traži broj godina djeteta — obavezno polje u formi, ide u napomenu narudžbe. */
  trazitiGodine?: boolean;
}) {
  const router = useRouter();
  const { qty, setQty } = useDawnQty();
  const { open, setOpen } = useBookCheckoutModal();
  const { bundle } = useBundle();
  const { quantities, setQuantity } = useVariant();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(false);
  const [varijantaError, setVarijantaError] = useState(false);
  const [godineError, setGodineError] = useState(false);
  const [upsellChecked, setUpsellChecked] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  // Jedan ključ po otvorenoj formi: dupli klik ili retry šalju isti
  // ključ, pa backend vrati postojeću narudžbu umjesto da napravi drugu.
  const orderKeyRef = useRef("");
  const DELIVERY = 10;
  // Kad su paketi uključeni, cijena/količina dolaze IZ IZABRANOG PAKETA,
  // ne iz običnog birača količine — server ionako preračuna iz baze
  // (vidi createOrder u service.ts), ovo je samo za prikaz kupcu.
  const aktivanPaket = paketi.length > 0 ? bundle : null;
  // Kad proizvod ima 2+ varijante (npr. "za dječaka"/"za djevojčicu"),
  // kupac bira KOLIČINU PO SVAKOJ — može poručiti i kombinaciju (1+1) u
  // istoj narudžbi, ne bira se samo jedna opcija. Zamjenjuje obični
  // birač količine (kao i paketi, samo paketi imaju prioritet ako su
  // oba nekim slučajem uključena).
  const varijanteAktivne = varijante.length > 1 && !aktivanPaket;
  const varijantaTotal = varijante.reduce((s, v) => s + (quantities[v.id] ?? 0), 0);
  const varijanteNote = varijante
    .filter((v) => (quantities[v.id] ?? 0) > 0)
    .map((v) => `${quantities[v.id]}x ${v.naziv}`)
    .join(", ");
  // prikazCijena je cijena PO KOMADU (prikazuje se iznad birača količine,
  // uz precrtanu staru cijenu) — total ispod MORA pomnožiti sa stvarnom
  // količinom kad paket nije aktivan, inače dugme/fbq/ "/hvala" pokazuju
  // cijenu kao da je naručen samo 1 komad bez obzira na birač (bug
  // prijavljen 2026-11-11 — total nikad nije množio sa qty).
  const prikazCijena = aktivanPaket ? aktivanPaket.cijena : cijena;
  const efektivnaKolicina = aktivanPaket
    ? aktivanPaket.kolicina
    : varijanteAktivne
    ? varijantaTotal
    : qty;
  const upsellDodatak = upsell && upsellChecked ? upsell.cijena : 0;
  const total =
    (aktivanPaket ? aktivanPaket.cijena : cijena * efektivnaKolicina) +
    DELIVERY +
    upsellDodatak;
  // Kad je paket izabran, kupac mora vidjeti IME PAKETA (npr. "PORODIČNI
  // PAKET – 440 dijelova"), ne osnovni naziv proizvoda (koji uvijek piše
  // broj dijelova OSNOVNOG pakovanja, npr. "220 dijelova") — inače kupac
  // koji je naručio veći paket misli da mu je stigao/naplaćen manji
  // (prijava kupca 2026-12-22: "piše mi 220 dijelova, naplaćeno 65 KM").
  const prikazNaziv = aktivanPaket ? aktivanPaket.naziv : naziv;

  // InitiateCheckout — kad se forma za narudžbu stvarno otvori, s ID-em
  // proizvoda iz Meta kataloga (isti kao u feedu). Jednom po stranici.
  const initFired = useRef(false);
  useEffect(() => {
    if (!open || initFired.current || !window.fbq) return;
    initFired.current = true;
    window.fbq("track", "InitiateCheckout", {
      content_name: prikazNaziv,
      ...(productId
        ? {
            content_ids: [productId],
            content_type: "product",
            contents: [{ id: productId, quantity: efektivnaKolicina || 1 }],
          }
        : {}),
      num_items: efektivnaKolicina || 1,
      value: total,
      currency: "BAM",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Default: 1 komad prve varijante, da kupac ne kreće od "0 KM" prije
  // nego što uopšte klikne nešto — i dalje može slobodno izmijeniti.
  useEffect(() => {
    if (!varijanteAktivne || varijantaTotal > 0) return;
    const prva = varijante[0];
    if (prva) setQuantity(prva.id, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [varijanteAktivne]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (varijanteAktivne && varijantaTotal < 1) {
      setVarijantaError(true);
      return;
    }
    setVarijantaError(false);

    const form = e.currentTarget;
    const formData = new FormData(form);
    const godine = String(formData.get("godine") || "").trim();

    if (trazitiGodine && !godine) {
      setGodineError(true);
      return;
    }
    setGodineError(false);

    setSubmitting(true);
    setError(false);

    const ime = `${formData.get("ime") || ""} ${
      formData.get("prezime") || ""
    }`.trim();

    if (!orderKeyRef.current) orderKeyRef.current = newIdempotencyKey();

    if (window.fbq) {
      window.fbq("track", "Lead", {
        content_name: prikazNaziv,
        value: total,
        currency: "BAM",
      });
    }

    const res = await submitOrder({
      idempotencyKey: orderKeyRef.current,
      customerName: ime,
      phone: String(formData.get("tel") || ""),
      address: String(formData.get("adresa") || ""),
      city: String(formData.get("grad") || ""),
      productId: productId ?? null,
      productName: naziv,
      quantity: efektivnaKolicina,
      unitPrice: aktivanPaket ? Math.round((aktivanPaket.cijena / aktivanPaket.kolicina) * 100) / 100 : cijena,
      bundleId: aktivanPaket?.id,
      upsellChecked: Boolean(upsell && upsellChecked),
      shippingPrice: DELIVERY,
      metaCapi: true,
      note:
        [
          varijanteNote ? `Varijante: ${varijanteNote}` : "",
          trazitiGodine && godine ? `Godine djeteta: ${godine}` : "",
        ]
          .filter(Boolean)
          .join(" | ") || undefined,
    });

    if (res.ok) {
      // Namjerno bez setSubmitting(false) na uspjehu — dugme ostaje
      // onemogućeno dok stranica prelazi na /hvala.
      markHvalaPurchaseAllowed();
      router.push(
        res.purchase
          ? hvalaUrl(prikazNaziv, res.purchase)
          : `/hvala?proizvod=${encodeURIComponent(prikazNaziv)}&value=${total}`
      );
      return;
    }

    setError(true);
    setSubmitting(false);
  }

  return (
    <>
      <span id="naruci" aria-hidden="true" />
      {open && (
        <div
          className="dawn-modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div
            className="dawn-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Naruči ${naziv}`}
          >
            <button
              ref={closeBtnRef}
              type="button"
              className="dawn-modal-close"
              aria-label="Zatvori"
              onClick={() => setOpen(false)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <div className="dawn-modal-product">
              {slika ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={slika} alt={naziv} />
              ) : (
                <div className="dawn-modal-product-placeholder" aria-hidden="true" />
              )}
              <div>
                <b>{naziv}</b>
                {aktivanPaket ? (
                  <span>{aktivanPaket.naziv}</span>
                ) : varijanteNote ? (
                  <span>{varijanteNote}</span>
                ) : podnaslov ? (
                  <span>{podnaslov}</span>
                ) : null}
              </div>
              <div className="dawn-modal-price">
                {aktivanPaket ? (
                  aktivanPaket.staraCijena !== null ? (
                    <span className="dawn-modal-price-old">{aktivanPaket.staraCijena} KM</span>
                  ) : null
                ) : staraCijena ? (
                  <span className="dawn-modal-price-old">{staraCijena} KM</span>
                ) : null}
                <span className="dawn-modal-price-new">{prikazCijena} KM</span>
              </div>
            </div>

            {aktivanPaket ? null : varijanteAktivne ? (
              <div className="dawn-modal-varijante-wrap">
                <p className="dawn-modal-varijante-naslov">Izaberi količinu</p>
                <div className="dawn-modal-varijante">
                  {varijante.map((v) => {
                    const q = quantities[v.id] ?? 0;
                    return (
                      <div className="dawn-modal-qty" key={v.id}>
                        <span>{v.naziv}</span>
                        <div className="dawn-qty" role="group" aria-label={v.naziv}>
                          <button
                            type="button"
                            onClick={() => setQuantity(v.id, q - 1)}
                            aria-label={`Smanji: ${v.naziv}`}
                          >
                            −
                          </button>
                          <span className="dawn-qty-val">{q}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setQuantity(v.id, q + 1);
                              setVarijantaError(false);
                            }}
                            aria-label={`Povećaj: ${v.naziv}`}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {varijantaError ? (
                  <p className="dawn-checkout-error">Izaberi bar jedan komad.</p>
                ) : null}
              </div>
            ) : (
              <div className="dawn-modal-qty">
                <span>Količina</span>
                <div className="dawn-qty" role="group" aria-label="Količina">
                  <button type="button" onClick={() => setQty(qty - 1)} aria-label="Smanji količinu">−</button>
                  <span className="dawn-qty-val">{qty}</span>
                  <button type="button" onClick={() => setQty(qty + 1)} aria-label="Povećaj količinu">+</button>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="dawn-checkout-fields">
              <div className="dawn-field-row">
                <div className="dawn-field">
                  <label htmlFor="ime">Ime *</label>
                  <input type="text" id="ime" name="ime" required placeholder="Amina" />
                </div>
                <div className="dawn-field">
                  <label htmlFor="prezime">Prezime *</label>
                  <input type="text" id="prezime" name="prezime" required placeholder="Hodžić" />
                </div>
              </div>
              <div className="dawn-field">
                <label htmlFor="tel">Broj telefona *</label>
                <input type="tel" id="tel" name="tel" required placeholder="npr. 061 123 456" />
              </div>
              <div className="dawn-field">
                <label htmlFor="adresa">Ulica i broj *</label>
                <input type="text" id="adresa" name="adresa" required placeholder="Titova 15" />
              </div>
              <div className="dawn-field">
                <label htmlFor="grad">Mjesto *</label>
                <input type="text" id="grad" name="grad" required placeholder="Sarajevo" />
              </div>

              {trazitiGodine ? (
                <div className="dawn-field">
                  <label htmlFor="godine">Godine vašeg mališana *</label>
                  <input
                    type="number"
                    id="godine"
                    name="godine"
                    min={0}
                    max={18}
                    required
                    placeholder="npr. 3"
                    onChange={() => setGodineError(false)}
                  />
                  {godineError ? (
                    <p className="dawn-checkout-error">Upiši godine djeteta.</p>
                  ) : null}
                </div>
              ) : null}

              {upsell ? (
                <label className="upsell">
                  <input
                    type="checkbox"
                    checked={upsellChecked}
                    onChange={(e) => setUpsellChecked(e.target.checked)}
                  />
                  {upsell.slika ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img className="upsell-img" src={upsell.slika} alt={upsell.targetNaziv} />
                  ) : null}
                  <span>{upsell.tekst || `Dodaj ${upsell.targetNaziv} za +${upsell.cijena} KM`}</span>
                </label>
              ) : null}

              <div className="dawn-modal-delivery">
                <span className="dawn-modal-delivery-dot" aria-hidden="true" />
                Kurirska dostava, plaćanje pouzećem
                <b>{DELIVERY} KM</b>
              </div>

              <button type="submit" className="dawn-btn-black" disabled={submitting}>
                {submitting ? "Šaljem…" : `PORUČI SADA (${total} KM) →`}
              </button>

              {error && (
                <p className="dawn-checkout-error">
                  Greška, pokušaj ponovo ili nam piši na mail.
                </p>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
