import { NextResponse, after } from "next/server";
import { syncOrderToSheet } from "@/lib/orders/service";
import { createKorpaOrder } from "@/lib/kolekcije/order";
import { capiConfigured, kontekstIzZahtjeva, purchaseEventId, sendPurchase } from "@/lib/meta/capi";

/**
 * JAVNI endpoint za narudžbu iz zajedničke korpe (kolekcije /kolekcije/...).
 * Ista pravila kao /api/orders: provjera, honeypot, rate limit, idempotency,
 * cijene i dostava iz baze — vidi createKorpaOrder u lib/kolekcije/order.ts.
 * Rezultat: JEDNA narudžba (glavni red + povezane stavke).
 */

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "";
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Neispravan zahtjev." }, { status: 400 });
  }

  try {
    const res = await createKorpaOrder({
      idempotencyKey: body.idempotencyKey,
      kolekcija: body.kolekcija,
      customerName: body.customerName,
      phone: body.phone,
      address: body.address,
      city: body.city,
      godine: body.godine,
      stavke: body.stavke,
      ocekivanoUkupno: body.ocekivanoUkupno,
      attribution:
        body.attribution && typeof body.attribution === "object"
          ? (body.attribution as Record<string, unknown>)
          : {},
      honeypot: body.honeypot,
      clientIp: clientIp(request),
    });

    if (!res.ok)
      return NextResponse.json(
        { error: res.error, ...(res.provjera ? { provjera: res.provjera } : {}) },
        { status: res.status }
      );

    const metaEventId = purchaseEventId(String(body.idempotencyKey ?? ""));
    if (!res.duplicate && body.metaCapi === true && capiConfigured()) {
      const ctx = kontekstIzZahtjeva(request, clientIp(request));
      const orders = res.orders;
      after(() => sendPurchase(orders, metaEventId, ctx));
    }

    if (!res.duplicate) {
      const orders = res.orders;
      after(async () => {
        for (const o of orders) {
          try {
            await syncOrderToSheet(o, {});
          } catch (e) {
            console.error("[korpa] sync pao:", e);
          }
        }
      });
    }

    return NextResponse.json({
      ok: true,
      orderNumber: res.orders[0].orderNumber,
      ukupno: res.ukupno,
      nazivi: res.nazivi,
      purchase: {
        eventId: metaEventId,
        value: res.ukupno,
        contents: res.orders
          .filter((o) => o.productId)
          .map((o) => ({ id: o.productId, quantity: o.quantity, item_price: o.unitPrice })),
      },
    });
  } catch (e) {
    console.error("[korpa] createKorpaOrder pao:", e);
    return NextResponse.json(
      {
        error:
          "Greška pri slanju narudžbe. Pokušajte ponovo ili nam pišite na svijetistrazivaca@gmail.com.",
      },
      { status: 500 }
    );
  }
}
