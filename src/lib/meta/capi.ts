import "server-only";

import { createHash } from "node:crypto";
import { META_PIXEL_ID, META_PIXEL_ID_2 } from "@/lib/constants";
import { normalizePhone } from "@/lib/orders/phone";
import type { Order } from "@/lib/orders/types";

/**
 * Meta Conversions API — server-side Purchase za CMS narudžbe i korpu.
 *
 * Deduplikacija: browser (fbq na /hvala) i server šalju ISTI event_id
 * ("pur_<idempotency ključ>"), pa Meta broji jednu kupovinu. Server šalje
 * samo kad je narudžba STVARNO nova (ne za dupli klik/retry s istim
 * ključem), a browser samo jednom (sessionStorage zastavica u /hvala).
 *
 * Uključuje se env varijablom META_CAPI_TOKEN (token iz Events Managera →
 * pixel → Settings → Conversions API → Generate access token). Bez nje se
 * ništa ne šalje. META_CAPI_TOKEN_2 = token za drugi pixel (ako ga nema,
 * koristi se isti). META_CAPI_TEST_CODE = test event code (Events Manager →
 * Test events) dok se provjerava.
 *
 * SAT MIRA (stari Checkout.tsx) ovdje NE prolazi — njen Purchase i dalje
 * šalje Google Apps Script, kao do sad.
 */

// Conversions API je dio Marketing API-ja; v21.0 je tamo istekao.
const API_VERSION = "v25.0";

export function capiConfigured(): boolean {
  return Boolean(process.env.META_CAPI_TOKEN);
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\s\p{P}\p{S}]/gu, "");

export { purchaseEventId } from "./eventId";

function cookie(header: string, name: string): string {
  const m = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}

export interface CapiKontekst {
  ip: string;
  userAgent: string;
  cookieHeader: string;
  /** Stranica s koje je došla narudžba (Referer). */
  url: string;
}

export function kontekstIzZahtjeva(request: Request, ip: string): CapiKontekst {
  return {
    ip,
    userAgent: request.headers.get("user-agent") ?? "",
    cookieHeader: request.headers.get("cookie") ?? "",
    url: request.headers.get("referer") ?? "https://www.maliistrazivaci.ba/",
  };
}

/** Purchase za glavnu narudžbu + povezane (cross-sell / korpa) — jedna kupovina. */
export async function sendPurchase(orders: Order[], eventId: string, k: CapiKontekst): Promise<void> {
  const token = process.env.META_CAPI_TOKEN;
  if (!token || !orders.length) return;
  const glavna = orders[0];

  const [ime, ...ostalo] = glavna.customerName.trim().split(/\s+/);
  const prezime = ostalo.join(" ");
  const tel = normalizePhone(glavna.phone);

  let fbc = cookie(k.cookieHeader, "_fbc");
  if (!fbc && glavna.fbclid) fbc = `fb.1.${Date.parse(glavna.createdAt) || Date.now()}.${glavna.fbclid}`;
  const fbp = cookie(k.cookieHeader, "_fbp");

  const userData: Record<string, unknown> = {
    country: [sha("ba")],
    client_user_agent: k.userAgent,
  };
  if (tel) userData.ph = [sha(`387${tel}`)];
  if (ime) userData.fn = [sha(norm(ime))];
  if (prezime) userData.ln = [sha(norm(prezime))];
  if (glavna.city) userData.ct = [sha(norm(glavna.city))];
  if (k.ip) userData.client_ip_address = k.ip;
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;

  const sPid = orders.filter((o) => o.productId);
  const event = {
    event_name: "Purchase",
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: "website",
    event_source_url: k.url,
    user_data: userData,
    custom_data: {
      currency: "BAM",
      value: Math.round(orders.reduce((s, o) => s + o.totalPrice, 0) * 100) / 100,
      content_type: "product",
      content_ids: sPid.map((o) => o.productId as string),
      contents: sPid.map((o) => ({ id: o.productId, quantity: o.quantity, item_price: o.unitPrice })),
      content_name: orders.map((o) => o.productName).join(", ").slice(0, 200),
      order_id: glavna.orderNumber,
    },
  };

  const pixeli: [string, string][] = [[META_PIXEL_ID, token]];
  if (META_PIXEL_ID_2) pixeli.push([META_PIXEL_ID_2, process.env.META_CAPI_TOKEN_2 || token]);

  const body: Record<string, unknown> = { data: [event] };
  if (process.env.META_CAPI_TEST_CODE) body.test_event_code = process.env.META_CAPI_TEST_CODE;

  await Promise.all(
    pixeli.map(async ([pixel, t]) => {
      try {
        const res = await fetch(
          `https://graph.facebook.com/${API_VERSION}/${pixel}/events?access_token=${encodeURIComponent(t)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          }
        );
        if (!res.ok) console.error(`[capi] pixel ${pixel}: ${res.status} ${(await res.text()).slice(0, 300)}`);
      } catch (e) {
        console.error(`[capi] pixel ${pixel} pao:`, e);
      }
    })
  );
}
