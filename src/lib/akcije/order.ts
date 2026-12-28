import "server-only";

import { getProduct, getProductCostPrice } from "@/lib/cms/repo";
import { consumeFifo } from "@/lib/nabavke/consume";
import { getOrderByIdempotencyKey, insertOrder, recentOrderCount } from "@/lib/orders/repo";
import { looksLikeBHPhone, normalizePhone } from "@/lib/orders/phone";
import type { Order } from "@/lib/orders/types";
import { getAktivnaAkcija, uAkcijskiProizvod } from "./repo";
import { DOSTAVA_KORPA } from "./types";

/**
 * Narudžba iz korpe (akcijska stranica) — više proizvoda, jedna dostava.
 *
 * Upisuje se kao GLAVNA narudžba (prvi proizvod + dostava) i POVEZANE
 * narudžbe za ostale proizvode (linked_order_id, dostava 0) — isti obrazac
 * kao cross-sell dodatak u createOrder(), pa zalihe (FIFO), zarada, Google
 * Sheet i A2B izvoz za kurira (spaja dodatke uz glavnu u jednu pošiljku)
 * rade bez ikakve izmjene.
 *
 * Cijena se NIKAD ne uzima iz browsera: za svaki proizvod se ponovo
 * pročita iz baze (akcijska cijena ako je upisana, inače objavljena).
 */

function clean(v: unknown, max = 500): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export interface KorpaOrderInput {
  idempotencyKey: unknown;
  akcijaSlug: unknown;
  customerName: unknown;
  phone: unknown;
  address: unknown;
  city: unknown;
  godine?: unknown;
  stavke: unknown;
  attribution?: Record<string, unknown>;
  honeypot?: unknown;
  clientIp?: string;
}

export type KorpaOrderResult =
  | { ok: true; orders: Order[]; duplicate: boolean; ukupno: number; nazivi: string[] }
  | { ok: false; status: number; error: string };

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function createKorpaOrder(raw: KorpaOrderInput): Promise<KorpaOrderResult> {
  if (clean(raw.honeypot)) return { ok: false, status: 400, error: "Neispravan zahtjev." };

  const customerName = clean(raw.customerName, 120);
  const phone = clean(raw.phone, 40);
  const address = clean(raw.address);
  const city = clean(raw.city, 120);
  if (customerName.length < 2) return { ok: false, status: 400, error: "Upišite ime i prezime." };
  if (!looksLikeBHPhone(phone)) return { ok: false, status: 400, error: "Upišite ispravan broj telefona." };
  if (address.length < 2) return { ok: false, status: 400, error: "Upišite adresu." };
  if (city.length < 2) return { ok: false, status: 400, error: "Upišite grad." };

  const idempotencyKey = clean(raw.idempotencyKey, 100);
  if (!idempotencyKey) return { ok: false, status: 400, error: "Nedostaje idempotency ključ." };

  const akcija = await getAktivnaAkcija(clean(raw.akcijaSlug, 80));
  if (!akcija) return { ok: false, status: 409, error: "Ova akcija više nije aktivna. Osvježite stranicu." };

  /* ---------- stavke: sve se provjeri iz baze ---------- */

  const sirove = Array.isArray(raw.stavke) ? raw.stavke.slice(0, 30) : [];
  type Stavka = {
    productId: string;
    naziv: string;
    cijena: number;
    kolicina: number;
    varijanta: string;
  };
  const stavke: Stavka[] = [];
  let trebaGodine = false;
  for (const s of sirove) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const id = clean(o.productId, 64);
    const kolicina = Math.min(50, Math.max(1, Math.trunc(Number(o.kolicina) || 1)));
    const p = id ? await getProduct(id) : null;
    if (
      !p ||
      p.status !== "published" ||
      !p.publishedData ||
      p.publishedData.cijena === null ||
      !p.publishedHero ||
      p.shopKategorija !== akcija.kategorija
    ) {
      return { ok: false, status: 409, error: "Jedan proizvod iz korpe više nije dostupan. Osvježite stranicu." };
    }
    if (p.rasprodano) {
      return { ok: false, status: 409, error: `${p.publishedData.naziv || p.naziv} je trenutno rasprodan. Uklonite ga iz korpe.` };
    }
    const ap = uAkcijskiProizvod(akcija, p);
    let varijanta = clean(o.varijanta, 120);
    if (ap.varijante.length) {
      if (!ap.varijante.includes(varijanta)) varijanta = ap.varijante[0];
    } else varijanta = "";
    if (ap.trazitiGodine) trebaGodine = true;
    stavke.push({ productId: p.id, naziv: ap.naziv, cijena: ap.cijena, kolicina, varijanta });
  }
  if (!stavke.length) return { ok: false, status: 400, error: "Korpa je prazna." };

  const godine = clean(raw.godine, 10);
  if (trebaGodine && !godine) return { ok: false, status: 400, error: "Upišite godine djeteta." };

  /* ---------- dupli klik / rate limit ---------- */

  const existing = await getOrderByIdempotencyKey(idempotencyKey);
  if (existing) {
    return {
      ok: true,
      orders: [existing],
      duplicate: true,
      ukupno: existing.totalPrice,
      nazivi: [existing.productName],
    };
  }

  const clientIp = clean(raw.clientIp, 60);
  const recent = await recentOrderCount(normalizePhone(phone), clientIp, 10);
  if (recent.byPhone >= 3 || recent.byIp >= 10) {
    return {
      ok: false,
      status: 429,
      error: "Primili smo već nekoliko narudžbi s ovog broja. Javit ćemo se, ili nam pišite na mail ako treba ispravka.",
    };
  }

  /* ---------- upis ---------- */

  const a = raw.attribution ?? {};
  const zajednicko = {
    customerName,
    phone,
    city,
    address,
    utmSource: clean(a.utmSource, 120),
    utmMedium: clean(a.utmMedium, 120),
    utmCampaign: clean(a.utmCampaign, 200),
    utmContent: clean(a.utmContent, 200),
    utmTerm: clean(a.utmTerm, 200),
    fbclid: clean(a.fbclid, 300),
    landingPage: clean(a.landingPage, 400),
    referrer: clean(a.referrer, 400),
    clientIp,
    source: "web",
  };

  const orders: Order[] = [];
  for (let i = 0; i < stavke.length; i++) {
    const s = stavke[i];
    let costPrice = 0;
    try {
      costPrice = (await getProductCostPrice(s.productId)) ?? 0;
    } catch (e) {
      console.error("[korpa] lookup nabavne cijene pao:", e);
    }
    const subtotal = r2(s.cijena * s.kolicina);
    const shippingPrice = i === 0 ? DOSTAVA_KORPA : 0;
    const note = [
      `Korpa (${akcija.naslov}) ${i + 1}/${stavke.length}`,
      s.varijanta ? `Varijanta: ${s.kolicina}x ${s.varijanta}` : "",
      godine ? `Godine djeteta: ${godine}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
    const order = await insertOrder({
      ...zajednicko,
      note,
      productId: s.productId,
      productName: s.naziv,
      quantity: s.kolicina,
      unitPrice: s.cijena,
      subtotal,
      shippingPrice,
      totalPrice: r2(subtotal + shippingPrice),
      costPrice,
      costTotal: r2(costPrice * s.kolicina),
      idempotencyKey: i === 0 ? idempotencyKey : `${idempotencyKey}_k${i + 1}`,
      ...(i > 0 ? { linkedOrderId: orders[0].id } : {}),
    });
    orders.push(order);
    await consumeFifo(s.productId, order.id, s.kolicina);
  }

  const ukupno = r2(stavke.reduce((sum, s) => sum + s.cijena * s.kolicina, 0) + DOSTAVA_KORPA);
  return { ok: true, orders, duplicate: false, ukupno, nazivi: stavke.map((s) => s.naziv) };
}
