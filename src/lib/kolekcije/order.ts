import "server-only";

import { sql } from "@/lib/cms/db";
import { getProductCostPrice, listProducts } from "@/lib/cms/repo";
import { consumeFifo } from "@/lib/nabavke/consume";
import { getOrderByIdempotencyKey, insertOrder, listLinkedOrders, recentOrderCount } from "@/lib/orders/repo";
import { looksLikeBHPhone, normalizePhone } from "@/lib/orders/phone";
import type { Order } from "@/lib/orders/types";
import type { Product } from "@/lib/cms/types";
import { getKorpaPostavke, listKolekcije } from "./repo";
import { cijeneUKolekciji, dostavaZa, faza, type Kolekcija, type KorpaPostavke } from "./types";

/**
 * Narudžba iz zajedničke korpe (kolekcije) = JEDNA narudžba s više stavki.
 *
 * Kako se upisuje: GLAVNI red u `orders` (prva stavka + dostava + broj
 * narudžbe koji vidi kupac/kurir) i po jedan POVEZANI red za svaku
 * sljedeću stavku (linked_order_id = glavna, dostava 0). To je isti
 * postojeći mehanizam kao cross-sell dodatak i "dodaj proizvod naknadno",
 * pa bez ikakve izmjene rade: FIFO zalihe po proizvodu, nabavna cijena i
 * zarada po proizvodu, Google Sheet, A2B izvoz (spaja sve u JEDNU
 * pošiljku i JEDNU otkupninu), statusi. Statistika broji samo glavne
 * redove kao narudžbe (vidi stats.ts), a prihod iz svih redova.
 *
 * Cijene, dostupnost i dostava se UVIJEK računaju ovdje iz baze — browser
 * šalje samo šta je u korpi i iznos koji je kupac vidio; ako se iznos
 * razlikuje (admin promijenio cijenu u međuvremenu), narudžba se NE pravi
 * nego kupac dobije osvježenu korpu da potvrdi novi iznos.
 */

function clean(v: unknown, max = 500): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface UlaznaStavka {
  productId: string;
  kolekcija: string;
  kolicina: number;
  varijanta: string;
}

export interface ProvjerenaStavka {
  key: string;
  productId: string;
  kolekcija: string;
  ok: boolean;
  /** Zašto se stavka ne može naručiti (prazno kad je ok). */
  razlog: string;
  naziv: string;
  cijena: number;
  redovna: number | null;
  kolicina: number;
  varijanta: string;
  trazitiGodine: boolean;
}

export interface ProvjeraKorpe {
  stavke: ProvjerenaStavka[];
  proizvodi: number;
  usteda: number;
  dostava: number;
  ukupno: number;
  postavke: KorpaPostavke;
}

function procitajStavke(raw: unknown): UlaznaStavka[] {
  const out: UlaznaStavka[] = [];
  for (const s of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const productId = clean(o.productId, 64);
    if (!productId) continue;
    out.push({
      productId,
      kolekcija: clean(o.kolekcija, 80),
      kolicina: Math.min(50, Math.max(1, Math.trunc(Number(o.kolicina) || 1))),
      varijanta: clean(o.varijanta, 120),
    });
  }
  return out;
}

/** Trenutne cijene/dostupnost za stavke korpe — isto se koristi za "osvježi korpu" i za samu narudžbu. */
export async function provjeriKorpu(raw: unknown): Promise<ProvjeraKorpe> {
  const ulaz = procitajStavke(raw);
  const [kolekcije, products, postavke] = await Promise.all([listKolekcije(), listProducts(), getKorpaPostavke()]);
  const kBySlug = new Map<string, Kolekcija>(kolekcije.map((k) => [k.slug, k]));
  const pById = new Map<string, Product>(products.map((p) => [p.id, p]));

  const stavke: ProvjerenaStavka[] = ulaz.map((u) => {
    const k = kBySlug.get(u.kolekcija);
    const p = pById.get(u.productId);
    const st = k?.proizvodi.find((x) => x.productId === u.productId);
    const d = p?.publishedData;
    const base = {
      key: `${u.productId}|${u.varijanta}`,
      productId: u.productId,
      kolekcija: u.kolekcija,
      kolicina: u.kolicina,
      naziv: d?.naziv || p?.naziv || "Proizvod",
      trazitiGodine: Boolean(p?.publishedHero?.trazitiGodineDjeteta),
    };
    const greska = (razlog: string): ProvjerenaStavka => ({
      ...base,
      ok: false,
      razlog,
      cijena: 0,
      redovna: null,
      varijanta: u.varijanta,
    });
    if (!k || faza(k) !== "aktivna") return greska("Akcija za ovaj proizvod je završena.");
    if (!p || !st || p.status !== "published" || !d || d.cijena === null || !p.publishedHero)
      return greska("Proizvod više nije dostupan u ovoj ponudi.");
    if (p.rasprodano) return greska("Trenutno rasprodano.");
    const varijante = (p.publishedHero.varijante ?? []).map((v) => v.naziv).filter(Boolean);
    const varijanta = varijante.length > 1 ? (varijante.includes(u.varijanta) ? u.varijanta : varijante[0]) : "";
    const c = cijeneUKolekciji(st, d.cijena, d.staraCijena);
    return { ...base, ok: true, razlog: "", cijena: c.cijena, redovna: c.redovna, varijanta, key: `${u.productId}|${varijanta}` };
  });

  const ok = stavke.filter((s) => s.ok);
  const proizvodi = r2(ok.reduce((s, x) => s + x.cijena * x.kolicina, 0));
  const usteda = r2(ok.reduce((s, x) => s + (x.redovna ? (x.redovna - x.cijena) * x.kolicina : 0), 0));
  const dostava = ok.length ? dostavaZa(proizvodi, postavke) : 0;
  return { stavke, proizvodi, usteda, dostava, ukupno: r2(proizvodi + dostava), postavke };
}

export interface KorpaOrderInput {
  idempotencyKey: unknown;
  /** Kolekcija na kojoj je kupac završio narudžbu (za evidenciju). */
  kolekcija: unknown;
  customerName: unknown;
  phone: unknown;
  address: unknown;
  city: unknown;
  godine?: unknown;
  stavke: unknown;
  /** Iznos koji je kupac vidio na dugmetu — ako se ne poklapa sa serverom, ništa se ne pravi. */
  ocekivanoUkupno: unknown;
  attribution?: Record<string, unknown>;
  honeypot?: unknown;
  clientIp?: string;
}

export type KorpaOrderResult =
  | { ok: true; orders: Order[]; duplicate: boolean; ukupno: number; nazivi: string[] }
  | { ok: false; status: number; error: string; provjera?: ProvjeraKorpe };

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

  // Dupli klik / ponovljen zahtjev: isti ključ = ista narudžba, ništa novo se ne pravi.
  const existing = await getOrderByIdempotencyKey(idempotencyKey);
  if (existing) {
    const orders = [existing, ...(await listLinkedOrders([existing.id]))];
    return {
      ok: true,
      orders,
      duplicate: true,
      ukupno: r2(orders.reduce((s, o) => s + o.totalPrice, 0)),
      nazivi: orders.map((o) => o.productName),
    };
  }

  const provjera = await provjeriKorpu(raw.stavke);
  if (!provjera.stavke.length) return { ok: false, status: 400, error: "Korpa je prazna." };
  if (provjera.stavke.some((s) => !s.ok)) {
    return {
      ok: false,
      status: 409,
      error: "Neki proizvodi iz korpe više nisu dostupni. Provjeri korpu.",
      provjera,
    };
  }
  if (Math.abs(provjera.ukupno - Number(raw.ocekivanoUkupno)) > 0.009) {
    return {
      ok: false,
      status: 409,
      error: `Cijene su se u međuvremenu promijenile. Novi iznos je ${provjera.ukupno} KM — provjeri korpu i potvrdi ponovo.`,
      provjera,
    };
  }

  const godine = clean(raw.godine, 10);
  if (provjera.stavke.some((s) => s.trazitiGodine) && !godine)
    return { ok: false, status: 400, error: "Upišite godine djeteta." };

  const clientIp = clean(raw.clientIp, 60);
  const recent = await recentOrderCount(normalizePhone(phone), clientIp, 10);
  if (recent.byPhone >= 3 || recent.byIp >= 10) {
    return {
      ok: false,
      status: 429,
      error: "Primili smo već nekoliko narudžbi s ovog broja. Javit ćemo se, ili nam pišite na mail ako treba ispravka.",
    };
  }

  const kolekcije = await listKolekcije();
  const kolekcijaSlug = clean(raw.kolekcija, 80) || provjera.stavke[0].kolekcija;
  const naslovKol = (slug: string) => kolekcije.find((k) => k.slug === slug)?.naslov ?? slug;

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

  const stavke = provjera.stavke;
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
    const shippingPrice = i === 0 ? provjera.dostava : 0;
    const note = [
      `Kolekcija: ${naslovKol(s.kolekcija)} · stavka ${i + 1}/${stavke.length}`,
      s.varijanta ? `Varijanta: ${s.kolicina}x ${s.varijanta}` : "",
      i === 0 && godine ? `Godine djeteta: ${godine}` : "",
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

  // Kolekcija po stavci (za analitiku kolekcija). Kolona dolazi iz
  // migracije kolekcije.sql — dok migracija nije pokrenuta, ovo tiho ne
  // uspije, a narudžba je VEĆ sačuvana (naziv kolekcije je i u napomeni).
  try {
    for (let i = 0; i < orders.length; i++) {
      await sql()`UPDATE orders SET kolekcija = ${stavke[i].kolekcija || kolekcijaSlug} WHERE id = ${orders[i].id}`;
      orders[i] = { ...orders[i], kolekcija: stavke[i].kolekcija || kolekcijaSlug };
    }
  } catch (e) {
    console.warn("[korpa] kolona orders.kolekcija ne postoji (pokreni migraciju kolekcije.sql):", (e as Error).message);
  }

  return { ok: true, orders, duplicate: false, ukupno: provjera.ukupno, nazivi: stavke.map((s) => s.naziv) };
}
