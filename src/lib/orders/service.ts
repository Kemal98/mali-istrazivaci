import "server-only";

import { getProductCostPrice, getPublishedProductBundle, getPublishedUpsell } from "@/lib/cms/repo";
import { consumeFifo } from "@/lib/nabavke/consume";
import {
  getOrderByIdempotencyKey,
  insertOrder,
  markSheetFailed,
  markSheetSynced,
  recentOrderCount,
} from "./repo";
import { looksLikeBHPhone, normalizePhone } from "./phone";
import { sarajevoToIso } from "./importer";
import { payloadFromOrder, sendToSheet } from "./sheets";
import type { CreateOrderInput, Order } from "./types";

/**
 * Jedno mjesto kroz koje prolazi svaka narudžba sa sajta.
 *
 * Redoslijed je namjeran i nije proizvoljan:
 *   1. validacija
 *   2. idempotency provjera (dupli klik / retry)
 *   3. rate limit
 *   4. UPIS U BAZU  <-- narudžba je od ovog trenutka sigurna
 *
 * Google Sheet se sinhronizuje POSLIJE toga, izvan ovog poziva (vidi
 * syncOrderToSheet + after() u /api/orders). Razlog: Apps Script
 * odgovara nepredvidivo (mjereno do 8.8s), a Vercel ubija funkciju nakon
 * 10s — čekanje na Sheet bi obaralo narudžbe koje su već uspjele, i
 * kupac bi bez potrebe čekao 5-9 sekundi na potvrdu.
 *
 * Baza je primarna evidencija. Sheet je kopija — ako padne, narudžba je
 * već sačuvana i admin je vidi sa oznakom "nije sinhronizovano" +
 * dugmetom za ponovni pokušaj.
 */

const MAX_TEXT = 500;
const MAX_NOTE = 2000;

function clean(v: unknown, max = MAX_TEXT): string {
  if (typeof v !== "string") return "";
  // kontrolni znakovi van (uključujući NUL koji Postgres ne prima u text)
  return v
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export type CreateOrderResult =
  | {
      ok: true;
      order: Order;
      duplicate: boolean;
      sheetSynced: boolean;
      /** Cross-sell dodatak (vidi upsellChecked) — druga, povezana narudžba, ako je napravljena. */
      linkedOrder?: Order;
    }
  | { ok: false; status: number; error: string };

export async function createOrder(
  raw: CreateOrderInput & { honeypot?: string; clientIp?: string }
): Promise<CreateOrderResult> {
  /* ---------- 1. validacija ---------- */

  // Bot zamka: skriveno polje koje pravi kupac nikad ne vidi ni ne popuni.
  // Vraćamo "ok" bez upisa da bot ne zna da je odbijen.
  if (clean(raw.honeypot)) {
    return { ok: false, status: 400, error: "Neispravan zahtjev." };
  }

  const customerName = clean(raw.customerName, 120);
  const phone = clean(raw.phone, 40);
  const address = clean(raw.address);
  const city = clean(raw.city, 120);
  const productName = clean(raw.productName, 200);

  if (customerName.length < 2)
    return { ok: false, status: 400, error: "Upišite ime i prezime." };
  if (!looksLikeBHPhone(phone))
    return { ok: false, status: 400, error: "Upišite ispravan broj telefona." };
  if (address.length < 2)
    return { ok: false, status: 400, error: "Upišite adresu." };
  if (city.length < 2)
    return { ok: false, status: 400, error: "Upišite grad." };
  if (!productName)
    return { ok: false, status: 400, error: "Nedostaje proizvod." };

  const shippingPrice = Math.max(0, Number(raw.shippingPrice) || 0);
  if (!Number.isFinite(shippingPrice))
    return { ok: false, status: 400, error: "Neispravna cijena." };

  let quantity = Math.min(50, Math.max(1, Math.trunc(Number(raw.quantity) || 1)));
  let unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
  let subtotal = Math.round(unitPrice * quantity * 100) / 100;
  let bundleLabel = "";

  // Paketna ponuda: cijena/količina se NIKAD ne uzimaju iz zahtjeva —
  // uvijek se pročitaju iz baze (ono što je javna stranica stvarno
  // prikazala), pa kupac ne može izmijeniti cijenu kroz browser. Ako je
  // bundleId poslan, a ne nađe se (paket obrisan/isključen u međuvremenu,
  // ili tuđ productId), narudžba se ODBIJA — ne pada tiho nazad na
  // klijentovu cijenu.
  const productId = raw.productId ? clean(raw.productId, 64) : null;
  const bundleId = clean(raw.bundleId, 40);
  if (bundleId) {
    if (!productId)
      return { ok: false, status: 400, error: "Nedostaje proizvod za izabrani paket." };
    const bundle = await getPublishedProductBundle(productId, bundleId);
    if (!bundle)
      return {
        ok: false,
        status: 409,
        error: "Izabrani paket više nije dostupan. Osvježite stranicu i pokušajte ponovo.",
      };
    quantity = bundle.kolicina;
    subtotal = Math.round(bundle.cijena * 100) / 100;
    // unit_price je informativno (kolona postoji za SVE narudžbe) —
    // izvedeno iz subtotal/quantity da zbir ostane tačan, umjesto da se
    // koristi "redovna" cijena po komadu koju paket baš i ne prati 1:1.
    unitPrice = Math.round((subtotal / quantity) * 100) / 100;
    bundleLabel = bundle.naziv;
  }

  if (!Number.isFinite(unitPrice) || !Number.isFinite(subtotal))
    return { ok: false, status: 400, error: "Neispravna cijena." };

  const totalPrice = Math.round((subtotal + shippingPrice) * 100) / 100;

  const idempotencyKey = clean(raw.idempotencyKey, 100);
  if (!idempotencyKey)
    return { ok: false, status: 400, error: "Nedostaje idempotency ključ." };

  /* ---------- 2. dupli klik / retry ---------- */

  const existing = await getOrderByIdempotencyKey(idempotencyKey);
  if (existing) {
    // Isti ključ = isti pokušaj naručivanja. Ne pravimo drugu narudžbu,
    // vraćamo prvu kao uspjeh — kupac ide na /hvala kao i prvi put.
    return {
      ok: true,
      order: existing,
      duplicate: true,
      sheetSynced: existing.sheetSynced,
    };
  }

  /* ---------- 3. rate limit ---------- */

  const phoneNormalized = normalizePhone(phone);
  const clientIp = clean(raw.clientIp, 60);
  const recent = await recentOrderCount(phoneNormalized, clientIp, 10);
  if (recent.byPhone >= 3 || recent.byIp >= 10) {
    return {
      ok: false,
      status: 429,
      error:
        "Primili smo već nekoliko narudžbi s ovog broja. Javit ćemo se, " +
        "ili nam pišite na mail ako treba ispravka.",
    };
  }

  /* ---------- 4. upis u bazu ---------- */

  // Nabavna cijena se "fotografiše" ovdje, u trenutku prodaje — ne
  // referenciše proizvod, pa kasnija promjena cijene kod dobavljača ne
  // mijenja retroaktivno stare narudžbe. Ako lookup padne (baza, ili
  // proizvod bez productId-a/bez unesene cijene), ostaje 0 = nepoznato;
  // ovo NIKAD ne smije oboriti narudžbu, pa je namjerno best-effort.
  let costPrice = 0;
  if (productId) {
    try {
      costPrice = (await getProductCostPrice(productId)) ?? 0;
    } catch (e) {
      console.error("[orders] lookup nabavne cijene pao:", e);
    }
  }
  const costTotal = Math.round(costPrice * quantity * 100) / 100;

  const a = raw.attribution ?? {};
  const order = await insertOrder({
    customerName,
    phone,
    email: clean(raw.email, 200),
    city,
    address,
    postalCode: clean(raw.postalCode, 20),
    note: clean(raw.note, MAX_NOTE),
    productId,
    productName,
    quantity,
    unitPrice,
    bundleLabel,
    subtotal,
    shippingPrice,
    totalPrice,
    costPrice,
    costTotal,
    utmSource: clean(a.utmSource, 120),
    utmMedium: clean(a.utmMedium, 120),
    utmCampaign: clean(a.utmCampaign, 200),
    utmContent: clean(a.utmContent, 200),
    utmTerm: clean(a.utmTerm, 200),
    fbclid: clean(a.fbclid, 300),
    landingPage: clean(a.landingPage, 400),
    referrer: clean(a.referrer, 400),
    idempotencyKey,
    clientIp,
    source: "web",
  });

  // FIFO povlačenje iz spremnih partija — isto best-effort kao lookup
  // nabavne cijene iznad: AWAIT-uje se (da se transakcija stvarno završi
  // prije nego serverless funkcija vrati odgovor — "fire and forget" bi na
  // Vercelu mogao biti ubijen na pola), ali consumeFifo nikad ne baca
  // dalje, pa ako padne, narudžba je VEĆ upisana i ostaje takva.
  if (productId) await consumeFifo(productId, order.id, quantity);

  /* ---------- 5. cross-sell dodatak (opciono) ---------- */

  // Isti princip kao paketna ponuda gore: NIKAD se ne vjeruje cijeni/
  // proizvodu koju šalje browser, čita se iz baze šta je stranica stvarno
  // prikazala u trenutku narudžbe. Best-effort — ako ponuda u međuvremenu
  // nije više aktivna, dodatak se tiho ne pravi, GLAVNA narudžba i dalje
  // uspijeva (kupac ništa od toga ne vidi).
  let linkedOrder: Order | undefined;
  if (raw.upsellChecked && productId) {
    try {
      const upsell = await getPublishedUpsell(productId);
      if (upsell) {
        let upsellCostPrice = 0;
        try {
          upsellCostPrice = (await getProductCostPrice(upsell.targetId)) ?? 0;
        } catch (e) {
          console.error("[orders] lookup nabavne cijene (cross-sell) pao:", e);
        }
        linkedOrder = await insertOrder({
          customerName,
          phone,
          email: clean(raw.email, 200),
          city,
          address,
          postalCode: clean(raw.postalCode, 20),
          note: clean(raw.note, MAX_NOTE),
          productId: upsell.targetId,
          productName: upsell.targetNaziv,
          quantity: 1,
          unitPrice: upsell.cijena,
          subtotal: upsell.cijena,
          // Dostava je već naplaćena na glavnoj narudžbi — ne duplo za dodatak.
          shippingPrice: 0,
          totalPrice: upsell.cijena,
          costPrice: upsellCostPrice,
          costTotal: upsellCostPrice,
          utmSource: clean(a.utmSource, 120),
          utmMedium: clean(a.utmMedium, 120),
          utmCampaign: clean(a.utmCampaign, 200),
          utmContent: clean(a.utmContent, 200),
          utmTerm: clean(a.utmTerm, 200),
          fbclid: clean(a.fbclid, 300),
          landingPage: clean(a.landingPage, 400),
          referrer: clean(a.referrer, 400),
          idempotencyKey: `${idempotencyKey}_upsell`,
          clientIp,
          source: "web",
          linkedOrderId: order.id,
        });
        await consumeFifo(upsell.targetId, linkedOrder.id, 1);
      }
    } catch (e) {
      console.error("[orders] cross-sell dodatak pao:", e);
    }
  }

  // Sheet sync NE ide ovdje — radi se poslije odgovora kupcu.
  return { ok: true, order, duplicate: false, sheetSynced: false, linkedOrder };
}

/**
 * Ručni unos narudžbe u adminu — kupac je naručio preko Messengera,
 * Vibera ili telefona, ne kroz sajt. Isti upis kao createOrder() (baza,
 * fotografija nabavne cijene, ide u Google Sheet za kurira), ali bez
 * kupčevih zaštita koje ovdje nemaju smisla: nema honeypot bota, a rate
 * limit po IP-u bi admina blokirao već kod desetog ručnog unosa u istoj
 * sesiji (upravo ovakav slučaj — više zaostalih Messenger narudžbi
 * odjednom). Idempotency ključ se generiše ovdje, admin ga ne šalje.
 */
export interface CreateManualOrderInput {
  customerName: string;
  phone: string;
  address: string;
  city: string;
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  shippingPrice: number;
  note?: string;
  /** npr. "messenger", "viber", "telefon" — ide u utm_source, pa se vidi kao poseban kanal u statistici. */
  channel?: string;
  /**
   * Datum kad je narudžba STVARNO primljena na Messengeru/Viberu/telefonu
   * ("YYYY-MM-DD", kalendarski dan po Sarajevu) — admin je često upisuje
   * u sistem kasnije nego što je stigla. Kad je upisan, narudžba se
   * bilježi pod TIM danom (vrijeme u danu = trenutno, sat kad se unosi),
   * a ne pod danom unosa, pa se tačno pojavljuje u dnevnim statistikama.
   * Prazno/nema = koristi se sadašnji trenutak (kao do sad).
   */
  orderDate?: string;
  /** id ORIGINALNE narudžbe ako je ovo zamjena za pogrešno poslan artikal (vidi createReplacementOrder ispod). */
  replacesOrderId?: string;
  /** id GLAVNE narudžbe ako je ovo dodatak uz nju (vidi addProductToOrder ispod). */
  linkedOrderId?: string;
}

/** "YYYY-MM-DD" (kalendarski dan po Sarajevu) + trenutno doba dana -> ISO. */
function orderDateToIso(dateStr: string): string | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Sarajevo",
    hour12: false,
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const parts = fmt.formatToParts(now);
  const g = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? 0);
  const [, y, mo, d] = m;
  return sarajevoToIso(Number(y), Number(mo), Number(d), g("hour"), g("minute"), g("second"));
}

export async function createManualOrder(
  raw: CreateManualOrderInput
): Promise<CreateOrderResult> {
  const customerName = clean(raw.customerName, 120);
  const phone = clean(raw.phone, 40);
  const address = clean(raw.address);
  const city = clean(raw.city, 120);
  const productName = clean(raw.productName, 200);

  if (customerName.length < 2)
    return { ok: false, status: 400, error: "Upišite ime i prezime." };
  if (!looksLikeBHPhone(phone))
    return { ok: false, status: 400, error: "Upišite ispravan broj telefona." };
  if (address.length < 2)
    return { ok: false, status: 400, error: "Upišite adresu." };
  if (city.length < 2)
    return { ok: false, status: 400, error: "Upišite grad." };
  if (!productName)
    return { ok: false, status: 400, error: "Nedostaje proizvod." };

  const quantity = Math.min(50, Math.max(1, Math.trunc(Number(raw.quantity) || 1)));
  const unitPrice = Math.max(0, Number(raw.unitPrice) || 0);
  const shippingPrice = Math.max(0, Number(raw.shippingPrice) || 0);
  if (!Number.isFinite(unitPrice) || !Number.isFinite(shippingPrice))
    return { ok: false, status: 400, error: "Neispravna cijena." };

  const subtotal = Math.round(unitPrice * quantity * 100) / 100;
  const totalPrice = Math.round((subtotal + shippingPrice) * 100) / 100;

  const productId = raw.productId ? clean(raw.productId, 64) : null;

  let costPrice = 0;
  if (productId) {
    try {
      costPrice = (await getProductCostPrice(productId)) ?? 0;
    } catch (e) {
      console.error("[orders] lookup nabavne cijene pao:", e);
    }
  }
  const costTotal = Math.round(costPrice * quantity * 100) / 100;

  const channel = clean(raw.channel, 40) || "messenger";
  const createdAt = raw.orderDate ? orderDateToIso(raw.orderDate) ?? undefined : undefined;
  const order = await insertOrder({
    customerName,
    phone,
    email: "",
    city,
    address,
    postalCode: "",
    note: clean(raw.note, MAX_NOTE),
    productId,
    productName,
    quantity,
    unitPrice,
    subtotal,
    shippingPrice,
    totalPrice,
    costPrice,
    costTotal,
    utmSource: channel,
    utmMedium: "",
    utmCampaign: "",
    utmContent: "",
    utmTerm: "",
    fbclid: "",
    landingPage: "",
    referrer: "",
    idempotencyKey: `admin_${globalThis.crypto.randomUUID()}`,
    clientIp: "",
    source: "manual",
    createdAt,
    replacesOrderId: raw.replacesOrderId ? clean(raw.replacesOrderId, 64) : "",
    linkedOrderId: raw.linkedOrderId ? clean(raw.linkedOrderId, 64) : "",
  });

  if (productId) await consumeFifo(productId, order.id, quantity);

  return { ok: true, order, duplicate: false, sheetSynced: false };
}

/**
 * "Zamjena" — kupcu je greškom poslan pogrešan artikal. Pravi NOVU
 * narudžbu za ispravan proizvod (0 KM, kupac ne plaća ponovo — dostavu
 * je već platio na originalnoj narudžbi), sa istim podacima o kupcu kao
 * originalna. Ide kroz isti red za pakovanje/A2B izvoz kao svaka druga
 * narudžba, samo sa replaces_order_id koji je veže za original (vidi
 * schema.sql — NIJE isto što i linked_order_id). Nabavna cijena se i
 * dalje računa (stvarno šalješ još jedan komad), pa Zarada ispravno
 * pokaže trošak greške.
 */
export async function createReplacementOrder(
  original: Order,
  input: { productId?: string | null; productName: string; quantity: number; note?: string }
): Promise<CreateOrderResult> {
  return createManualOrder({
    customerName: original.customerName,
    phone: original.phone,
    address: original.address,
    city: original.city,
    productId: input.productId ?? null,
    productName: input.productName,
    quantity: input.quantity,
    unitPrice: 0,
    shippingPrice: 0,
    note: input.note || `Zamjena za narudžbu ${original.orderNumber} (pogrešno poslan artikal).`,
    channel: "zamjena",
    replacesOrderId: original.id,
  });
}

/**
 * Kupac se javi naknadno (Messenger/Viber/telefon) na VEĆ postojeću
 * narudžbu i zatraži još nešto — ovo nije klasičan webshop gdje bi
 * sam dodao proizvod u korpu, pa admin ovdje doda dodatak RUČNO. Pravi
 * DRUGU narudžbu (svoj product_id/quantity/unit_price — zalihe/zarada
 * po proizvodu ostaju tačne), sa linked_order_id = id GLAVNE narudžbe,
 * dostava 0 (već naplaćena na glavnoj). a2bExport.ts ovo automatski
 * spoji u JEDNU pošiljku/otkupninu sa glavnom narudžbom — isti
 * mehanizam kao cross-sell čekbox na sajtu (vidi createOrder iznad).
 */
export async function addProductToOrder(
  main: Order,
  input: {
    productId?: string | null;
    productName: string;
    quantity: number;
    unitPrice: number;
    channel?: string;
    note?: string;
  }
): Promise<CreateOrderResult> {
  return createManualOrder({
    customerName: main.customerName,
    phone: main.phone,
    address: main.address,
    city: main.city,
    productId: input.productId ?? null,
    productName: input.productName,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    shippingPrice: 0,
    note: input.note || `Dodatak uz narudžbu ${main.orderNumber} (javio se naknadno).`,
    channel: input.channel || "messenger",
    linkedOrderId: main.id,
  });
}

/**
 * Upis u Google Sheet. Zove se iz after() — dakle POSLIJE nego što je
 * kupac dobio potvrdu, pa ga čekanje na Apps Script ne odgađa.
 */
export async function syncOrderToSheet(
  order: Order,
  extras: Record<string, unknown> = {}
): Promise<void> {
  const res = await sendToSheet(payloadFromOrder(order, extras));
  if (res.ok) {
    await markSheetSynced(order.id);
    return;
  }
  console.error(
    `[orders] Sheet sync pao za ${order.orderNumber}: ${res.error}`
  );
  await markSheetFailed(order.id, res.error ?? "nepoznata greška");
}

/** Ponovni pokušaj sinhronizacije iz admina. */
export async function retrySheetSync(
  order: Order
): Promise<{ ok: boolean; error?: string }> {
  const res = await sendToSheet(payloadFromOrder(order));
  if (res.ok) {
    await markSheetSynced(order.id);
    return { ok: true };
  }
  await markSheetFailed(order.id, res.error ?? "nepoznata greška");
  return { ok: false, error: res.error };
}
