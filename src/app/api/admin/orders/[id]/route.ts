import { NextResponse } from "next/server";
import {
  addDeliveryIssue,
  deleteOrder,
  getOrder,
  getReplacementOrder,
  listEvents,
  listLinkedOrders,
  restoreOrder,
  setCustomerInfo,
  setShipping,
  setStatus,
  setWrongItemPickedUp,
} from "@/lib/orders/repo";
import { addProductToOrder, createReplacementOrder, retrySheetSync } from "@/lib/orders/service";
import { DELIVERY_ISSUE_REASONS, isOrderStatus } from "@/lib/orders/types";
import { str } from "@/lib/cms/sanitize";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order)
    return NextResponse.json({ error: "Nema narudžbe." }, { status: 404 });
  return NextResponse.json({
    order,
    events: await listEvents(id),
    replacementOrder: await getReplacementOrder(id),
    addOns: await listLinkedOrders([id]),
  });
}

/** Promjena statusa i/ili kurira/tracking broja. Sve ide u audit log. */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  let order = await getOrder(id);
  if (!order)
    return NextResponse.json({ error: "Nema narudžbe." }, { status: 404 });

  if (body.status !== undefined) {
    if (!isOrderStatus(body.status)) {
      return NextResponse.json({ error: "Nepoznat status." }, { status: 400 });
    }
    order = await setStatus(id, body.status);
  }

  if (body.courier !== undefined || body.trackingNumber !== undefined) {
    order = await setShipping(id, {
      courier: body.courier !== undefined ? str(body.courier, 80) : undefined,
      trackingNumber:
        body.trackingNumber !== undefined
          ? str(body.trackingNumber, 80)
          : undefined,
    });
  }

  if (
    body.customerName !== undefined ||
    body.phone !== undefined ||
    body.address !== undefined ||
    body.city !== undefined
  ) {
    order = await setCustomerInfo(id, {
      customerName:
        body.customerName !== undefined ? str(body.customerName, 150) : undefined,
      phone: body.phone !== undefined ? str(body.phone, 40) : undefined,
      address: body.address !== undefined ? str(body.address, 300) : undefined,
      city: body.city !== undefined ? str(body.city, 80) : undefined,
    });
  }

  return NextResponse.json({ order, events: await listEvents(id) });
}

/** action: retry-sheet | add-delivery-issue | restore */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const action = str(body?.action, 30);

  // "restore" radi baš na OBRISANOJ narudžbi — getOrder() ispod namjerno
  // ne vidi takve (filtrira deleted_at IS NULL), pa ova grana mora ići
  // prije tog provjere, ne poslije.
  if (action === "restore") {
    const order = await restoreOrder(id);
    if (!order)
      return NextResponse.json(
        { error: "Nema obrisane narudžbe sa tim ID-em." },
        { status: 404 }
      );
    return NextResponse.json({ ok: true, order });
  }

  const order = await getOrder(id);
  if (!order)
    return NextResponse.json({ error: "Nema narudžbe." }, { status: 404 });

  if (action === "add-delivery-issue") {
    const reason = str(body?.reason, 40);
    if (!(DELIVERY_ISSUE_REASONS as readonly string[]).includes(reason)) {
      return NextResponse.json({ error: "Nepoznat razlog." }, { status: 400 });
    }
    await addDeliveryIssue(
      id,
      reason as (typeof DELIVERY_ISSUE_REASONS)[number],
      str(body?.note, 500)
    );
    return NextResponse.json({ ok: true, events: await listEvents(id) });
  }

  if (action === "create-replacement") {
    const productId = body?.productId ? str(body.productId, 64) : null;
    const productName = str(body?.productName, 200);
    const quantity = Math.min(50, Math.max(1, Math.trunc(Number(body?.quantity) || 1)));
    if (!productName) {
      return NextResponse.json({ error: "Nedostaje proizvod." }, { status: 400 });
    }
    const res = await createReplacementOrder(order, {
      productId,
      productName,
      quantity,
      note: body?.note ? str(body.note, 2000) : undefined,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ ok: true, replacementOrder: res.order });
  }

  if (action === "set-wrong-item-picked-up") {
    const updated = await setWrongItemPickedUp(id, Boolean(body?.picked));
    return NextResponse.json({ order: updated, events: await listEvents(id) });
  }

  if (action === "add-product") {
    const productId = body?.productId ? str(body.productId, 64) : null;
    const productName = str(body?.productName, 200);
    const quantity = Math.min(50, Math.max(1, Math.trunc(Number(body?.quantity) || 1)));
    const unitPrice = Math.max(0, Number(body?.unitPrice) || 0);
    if (!productName) {
      return NextResponse.json({ error: "Nedostaje proizvod." }, { status: 400 });
    }
    const res = await addProductToOrder(order, {
      productId,
      productName,
      quantity,
      unitPrice,
      channel: body?.channel ? str(body.channel, 40) : undefined,
      note: body?.note ? str(body.note, 2000) : undefined,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ ok: true, addedOrder: res.order });
  }

  if (action !== "retry-sheet") {
    return NextResponse.json({ error: "Nepoznata akcija." }, { status: 400 });
  }

  const res = await retrySheetSync(order);
  return NextResponse.json({
    ok: res.ok,
    error: res.error,
    order: await getOrder(id),
  });
}

/** Briše narudžbu (npr. greškom upisana) — vidi deleteOrder u repo.ts. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const deleted = await deleteOrder(id);
  if (!deleted)
    return NextResponse.json({ error: "Nema narudžbe." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
