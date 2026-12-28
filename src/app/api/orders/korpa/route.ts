import { NextResponse, after } from "next/server";
import { syncOrderToSheet } from "@/lib/orders/service";
import { createKorpaOrder } from "@/lib/akcije/order";

/**
 * JAVNI endpoint za narudžbu iz korpe (akcijske stranice /akcija/...).
 * Ista pravila kao /api/orders: provjera, honeypot, rate limit, idempotency,
 * cijene iz baze — vidi createKorpaOrder u lib/akcije/order.ts.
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
      akcijaSlug: body.akcijaSlug,
      customerName: body.customerName,
      phone: body.phone,
      address: body.address,
      city: body.city,
      godine: body.godine,
      stavke: body.stavke,
      attribution:
        body.attribution && typeof body.attribution === "object"
          ? (body.attribution as Record<string, unknown>)
          : {},
      honeypot: body.honeypot,
      clientIp: clientIp(request),
    });

    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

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
