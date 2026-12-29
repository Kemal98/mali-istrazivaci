"use client";

import { useState } from "react";
import Link from "next/link";
import { datum } from "@/lib/cms/datum";
import { channelOf } from "@/lib/orders/attribution";
import {
  DELIVERY_ISSUE_REASONS,
  ORDER_STATUSES,
  STATUS_CLASS,
  STATUS_COLOR,
  STATUS_ICON,
  STATUS_LABEL,
  type Order,
  type OrderEvent,
  type OrderStatus,
} from "@/lib/orders/types";
import { SelectField, NumberField, TextField, Toggle } from "./fields";

// Isti kanali kao u AddOrderButton.tsx ("Narudžba van sajta") — ovdje za
// dodatak koji kupac zatraži naknadno (vidi addProductToOrder).
const CHANNELS = [
  { value: "messenger", label: "Messenger" },
  { value: "viber", label: "Viber" },
  { value: "telefon", label: "Telefon" },
  { value: "ostalo", label: "Ostalo" },
];

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </>
  );
}

/** Naziv kolekcije iz napomene koju korpa upisuje ("Kolekcija: <naslov> · stavka i/n"). */
function kolekcijaIzNapomene(note: string): string {
  return /^Kolekcija: (.+?) · stavka \d+\/\d+/.exec(note)?.[1] ?? "";
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cijela narudžba kad ima više stavki (korpa iz kolekcije, cross-sell
 * dodatak, naknadno dodan proizvod): jedan broj, jedan kupac, jedna
 * pošiljka i JEDNA otkupnina — tačno ono što kurir naplaćuje.
 */
function StavkeNarudzbe({ order, addOns }: { order: Order; addOns: Order[] }) {
  const sve = [order, ...addOns];
  const proizvodi = r2(sve.reduce((s, o) => s + o.subtotal, 0));
  const dostava = r2(sve.reduce((s, o) => s + o.shippingPrice, 0));
  const popust = r2(sve.reduce((s, o) => s + (o.discount || 0), 0));
  const ukupno = r2(sve.reduce((s, o) => s + o.totalPrice, 0));
  const kolekcija = kolekcijaIzNapomene(order.note);
  return (
    <div className="adm-card">
      <div className="adm-card-title">Stavke narudžbe ({sve.length}) — jedna pošiljka</div>
      {kolekcija ? (
        <p className="adm-hint" style={{ marginTop: 0 }}>
          🛒 Naručeno iz kolekcije: <b>{kolekcija}</b>
        </p>
      ) : null}
      <div className="adm-table-wrap" style={{ marginBottom: 12 }}>
        <table className="adm-table">
          <thead>
            <tr>
              <th>Proizvod</th>
              <th>Kol.</th>
              <th>Cijena/kom</th>
              <th>Ukupno</th>
            </tr>
          </thead>
          <tbody>
            {sve.map((o) => {
              const varijanta = /Varijanta: (?:\d+x )?([^|]+)/.exec(o.note)?.[1]?.trim();
              return (
                <tr key={o.id}>
                  <td>
                    {o.id === order.id ? (
                      o.productName
                    ) : (
                      <Link href={`/admin/orders/${o.id}`}>{o.productName}</Link>
                    )}
                    {varijanta ? <div className="adm-hint">{varijanta}</div> : null}
                  </td>
                  <td>{o.quantity}</td>
                  <td>{o.unitPrice} KM</td>
                  <td>{o.subtotal} KM</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="adm-money-row">
        <span>Proizvodi</span>
        <b>{proizvodi} KM</b>
      </div>
      <div className="adm-money-row">
        <span>Dostava</span>
        <b>{dostava} KM</b>
      </div>
      {popust ? (
        <div className="adm-money-row">
          <span>Popust</span>
          <b>−{popust} KM</b>
        </div>
      ) : null}
      <div className="adm-money-row adm-money-total">
        <span>KURIR NAPLATI ZA CIJELU POŠILJKU</span>
        <b>{ukupno} KM</b>
      </div>
      <p className="adm-hint" style={{ marginTop: 10 }}>
        A2B izvoz ove stavke šalje kao jednu pošiljku s jednom otkupninom. Promjena statusa ove (glavne)
        narudžbe važi i za stavke; zarada i zalihe se vode po svakoj stavci.
      </p>
    </div>
  );
}

/** Ljudski opis jednog zapisa iz audit loga. */
function eventText(e: OrderEvent): string {
  if (e.kind === "created") return "Narudžba primljena";
  if (e.kind === "status") {
    const from = STATUS_LABEL[e.oldValue as OrderStatus] ?? e.oldValue;
    const to = STATUS_LABEL[e.newValue as OrderStatus] ?? e.newValue;
    return `Status: ${from} → ${to}`;
  }
  if (e.kind === "sheet") {
    return e.newValue === "synced"
      ? "Upisano u Google Sheet"
      : `Google Sheet nije uspio${e.note ? `: ${e.note}` : ""}`;
  }
  if (e.kind === "field") {
    const labels: Record<string, string> = {
      tracking_number: "Tracking broj",
      courier: "Kurir",
      customer_name: "Ime",
      phone: "Telefon",
      address: "Adresa",
      city: "Grad",
    };
    if (e.field === "wrong_item_picked_up_at") {
      return e.newValue
        ? "Pogrešan artikal — kurir pokupio nazad"
        : "Pogrešan artikal — označeno da NIJE (još) pokupljeno";
    }
    const name = labels[e.field] ?? e.field;
    return e.oldValue
      ? `${name}: ${e.oldValue} → ${e.newValue || "(prazno)"}`
      : `${name} dodat: ${e.newValue}`;
  }
  if (e.kind === "merged") return `Spojene narudžbe u ovu: ${e.note}`;
  if (e.kind === "merged_into") return `Spojeno u drugu narudžbu: ${e.note}`;
  if (e.kind === "deleted") return "Narudžba obrisana";
  if (e.kind === "restored") return "Narudžba vraćena (poništeno brisanje)";
  if (e.kind === "delivery_issue")
    return `Ne isporučeno — ${e.field}${e.note ? `: ${e.note}` : ""}`;
  return e.kind;
}

export default function OrderDetail({
  order: initialOrder,
  events: initialEvents,
  replacementOrder: initialReplacementOrder,
  originalOrder,
  products,
  addOns: initialAddOns,
  mainOrder,
}: {
  order: Order;
  events: OrderEvent[];
  /** Zamjenska narudžba napravljena za ovu (vidi createReplacementOrder), ako postoji. */
  replacementOrder: Order | null;
  /** Ako JE ova narudžba zamjena za drugu (order.replacesOrderId), ta originalna narudžba. */
  originalOrder: Order | null;
  products: { id: string; naziv: string; cijena: number | null }[];
  /** Dodaci naknadno zatraženi preko Messengera/Vibera/telefona (vidi addProductToOrder). */
  addOns: Order[];
  /** Ako JE ova narudžba sama dodatak uz drugu (order.linkedOrderId), ta glavna narudžba. */
  mainOrder: Order | null;
}) {
  const [order, setOrder] = useState(initialOrder);
  const [events, setEvents] = useState(initialEvents);
  const [replacementOrder, setReplacementOrder] = useState(initialReplacementOrder);
  const [addOns, setAddOns] = useState(initialAddOns);
  const [courier, setCourier] = useState(initialOrder.courier);
  const [tracking, setTracking] = useState(initialOrder.trackingNumber);
  const [custName, setCustName] = useState(initialOrder.customerName);
  const [custPhone, setCustPhone] = useState(initialOrder.phone);
  const [custAddress, setCustAddress] = useState(initialOrder.address);
  const [custCity, setCustCity] = useState(initialOrder.city);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [issueReason, setIssueReason] = useState<string>(DELIVERY_ISSUE_REASONS[0]);
  const [issueNote, setIssueNote] = useState("");

  const [zamOpen, setZamOpen] = useState(false);
  const zamDefaultProduct =
    products.find((p) => p.id === order.productId) ?? products[0];
  const [zamProductId, setZamProductId] = useState(zamDefaultProduct?.id ?? "");
  const [zamQuantity, setZamQuantity] = useState<number | null>(order.quantity || 1);
  const [zamNote, setZamNote] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [addProductId, setAddProductId] = useState(products[0]?.id ?? "");
  const [addQuantity, setAddQuantity] = useState<number | null>(1);
  const [addUnitPrice, setAddUnitPrice] = useState<number | null>(products[0]?.cijena ?? 0);
  const [addChannel, setAddChannel] = useState("messenger");
  const [addNote, setAddNote] = useState("");

  function pickAddProduct(id: string) {
    setAddProductId(id);
    const p = products.find((x) => x.id === id);
    if (p) setAddUnitPrice(p.cijena ?? 0);
  }

  const custDirty =
    custName !== order.customerName ||
    custPhone !== order.phone ||
    custAddress !== order.address ||
    custCity !== order.city;

  // Heuristika za "spojena narudžba": mergeOrders u repo.ts piše
  // "Proizvod" kao "1x A, 2x B" — pravi nazivi proizvoda u ovom shopu
  // nemaju zarez, pa je ovo dovoljno pouzdano bez posebnog polja u bazi.
  const isMerged = order.productName.includes(", ");

  // "Ne isporučeno" upisi imaju svoju karticu — izdvoje se iz opšte
  // "Historije izmjena" da se ne dupliraju na dva mjesta.
  const issueEvents = events.filter((e) => e.kind === "delivery_issue");
  const historyEvents = events.filter((e) => e.kind !== "delivery_issue");

  async function patch(body: Record<string, unknown>, okMsg: string) {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.order) {
      setOrder(data.order);
      setEvents(data.events ?? events);
      setMsg(okMsg);
    } else {
      setMsg(data?.error || "Greška.");
    }
  }

  async function retrySheet() {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry-sheet" }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.order) setOrder(data.order);
    setMsg(
      data?.ok
        ? "Upisano u Google Sheet."
        : `Nije uspjelo: ${data?.error ?? "nepoznata greška"}`
    );
  }

  async function addIssue() {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add-delivery-issue",
        reason: issueReason,
        note: issueNote,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.ok) {
      setEvents(data.events ?? events);
      setIssueNote("");
      setMsg("Upis dodat.");
    } else {
      setMsg(data?.error || "Greška.");
    }
  }

  async function createReplacement() {
    const product = products.find((p) => p.id === zamProductId);
    if (!product) {
      setMsg("Izaberite proizvod.");
      return;
    }
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create-replacement",
        productId: product.id,
        productName: product.naziv,
        quantity: zamQuantity ?? 1,
        note: zamNote,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.ok) {
      setReplacementOrder(data.replacementOrder);
      setZamOpen(false);
      setMsg(`Zamjena napravljena: ${data.replacementOrder.orderNumber}.`);
    } else {
      setMsg(data?.error || "Greška.");
    }
  }

  async function togglePickedUp(picked: boolean) {
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set-wrong-item-picked-up", picked }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.order) {
      setOrder(data.order);
      setEvents(data.events ?? events);
    } else {
      setMsg(data?.error || "Greška.");
    }
  }

  async function addProduct() {
    const product = products.find((p) => p.id === addProductId);
    if (!product) {
      setMsg("Izaberite proizvod.");
      return;
    }
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add-product",
        productId: product.id,
        productName: product.naziv,
        quantity: addQuantity ?? 1,
        unitPrice: addUnitPrice ?? 0,
        channel: addChannel,
        note: addNote,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.ok) {
      setAddOns([...addOns, data.addedOrder]);
      setAddOpen(false);
      setAddQuantity(1);
      setAddNote("");
      setMsg(`Dodatak napravljen: ${data.addedOrder.orderNumber}.`);
    } else {
      setMsg(data?.error || "Greška.");
    }
  }

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>{order.orderNumber}</h1>
          <p>
            {datum(order.createdAt)} ·{" "}
            <span className={`adm-st ${STATUS_CLASS[order.status]}`}>
              {STATUS_ICON[order.status]} {STATUS_LABEL[order.status]}
            </span>
          </p>
        </div>
        <div className="adm-head-actions">
          <select
            className="adm-st-select"
            style={{
              maxWidth: 180,
              padding: "8px 10px",
              background: STATUS_COLOR[order.status].bg,
              color: STATUS_COLOR[order.status].fg,
              borderColor: STATUS_COLOR[order.status].bg,
            }}
            value={order.status}
            disabled={busy}
            onChange={(e) =>
              patch(
                { status: e.target.value },
                `Status promijenjen na „${
                  STATUS_LABEL[e.target.value as OrderStatus]
                }".`
              )
            }
            aria-label="Promijeni status"
          >
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_ICON[s]} {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          <Link className="adm-btn" href="/admin/orders">
            ← NAZAD NA LISTU
          </Link>
        </div>
      </div>

      {msg ? <div className="adm-note adm-note-ok">{msg}</div> : null}

      <div className="adm-detail-grid">
        <div>
          <div className="adm-card">
            <div className="adm-card-title">Kupac</div>
            <p className="adm-hint" style={{ marginBottom: 10 }}>
              Ispravi ako je greška u kucanju (npr. pogrešan broj telefona).
            </p>
            <div className="adm-row">
              <div className="adm-field">
                <label htmlFor="c-ime">Ime</label>
                <input
                  id="c-ime"
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                />
              </div>
              <div className="adm-field">
                <label htmlFor="c-tel">Telefon</label>
                <input
                  id="c-tel"
                  type="text"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                />
              </div>
            </div>
            <div className="adm-row">
              <div className="adm-field">
                <label htmlFor="c-adresa">Adresa</label>
                <input
                  id="c-adresa"
                  type="text"
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                />
              </div>
              <div className="adm-field">
                <label htmlFor="c-grad">Grad</label>
                <input
                  id="c-grad"
                  type="text"
                  value={custCity}
                  onChange={(e) => setCustCity(e.target.value)}
                />
              </div>
            </div>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={busy || !custDirty}
              onClick={() =>
                patch(
                  {
                    customerName: custName,
                    phone: custPhone,
                    address: custAddress,
                    city: custCity,
                  },
                  "Podaci o kupcu snimljeni."
                )
              }
            >
              SNIMI KUPCA
            </button>
            {order.email ? (
              <dl className="adm-dl" style={{ marginTop: 14 }}>
                <Row label="Email" value={order.email} />
                {order.note ? <Row label="Napomena" value={order.note} /> : null}
              </dl>
            ) : order.note ? (
              <dl className="adm-dl" style={{ marginTop: 14 }}>
                <Row label="Napomena" value={order.note} />
              </dl>
            ) : null}
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Proizvod i naplata</div>
            <dl className="adm-dl" style={{ marginBottom: 14 }}>
              <Row label="Proizvod" value={order.productName} />
              {order.bundleLabel ? (
                <Row label="📦 Izabrani paket" value={order.bundleLabel} />
              ) : null}
              {/* Spojena narudžba (vidi mergeOrders) već ima "1x A, 2x B"
                  u "Proizvod" — Količina/Cijena-po-komadu bi tu bili
                  zbunjujući (odnose se samo na prvobitni, jedan proizvod). */}
              {!isMerged && (
                <>
                  <Row label="Količina" value={order.quantity} />
                  <Row label="Cijena/kom" value={`${order.unitPrice} KM`} />
                </>
              )}
            </dl>
            <div className="adm-money-row">
              <span>Proizvod</span>
              <b>{order.subtotal} KM</b>
            </div>
            <div className="adm-money-row">
              <span>Dostava</span>
              <b>{order.shippingPrice} KM</b>
            </div>
            {order.discount ? (
              <div className="adm-money-row">
                <span>Popust</span>
                <b>−{order.discount} KM</b>
              </div>
            ) : null}
            <div className="adm-money-row adm-money-total">
              <span>KURIR NAPLATI KUPCU</span>
              <b>{order.totalPrice} KM</b>
            </div>
            {order.costTotal > 0 ? (
              <>
                <div className="adm-money-row" style={{ marginTop: 10 }}>
                  <span>Nabavna cijena</span>
                  <b>−{order.costTotal} KM</b>
                </div>
                <div className="adm-money-row adm-money-total">
                  <span>PROFIT</span>
                  <b style={{ color: "#148a4b" }}>
                    {Math.round((order.subtotal - order.costTotal) * 100) / 100} KM
                  </b>
                </div>
              </>
            ) : (
              <p className="adm-hint" style={{ marginTop: 10 }}>
                Nabavna cijena nije upisana za ovaj proizvod — profit se ne
                može izračunati. Upiši je u uređivaču proizvoda.
              </p>
            )}
            <p className="adm-hint" style={{ marginTop: 10 }}>
              Plaćanje: <b>pouzećem</b>. U statistici se kao prihod računa
              samo <b>vrijednost proizvoda ({order.subtotal} KM)</b> —
              dostava ide kuriru.
            </p>
          </div>

          {!mainOrder && addOns.length > 0 ? (
            <StavkeNarudzbe order={order} addOns={addOns} />
          ) : null}

          <div className="adm-card">
            <div className="adm-card-title">Dostava</div>
            <div className="adm-row">
              <div className="adm-field">
                <label htmlFor="d-courier">Kurirska služba</label>
                <input
                  id="d-courier"
                  type="text"
                  value={courier}
                  onChange={(e) => setCourier(e.target.value)}
                  placeholder="npr. BH Pošta, X Express…"
                />
              </div>
              <div className="adm-field">
                <label htmlFor="d-track">Tracking broj</label>
                <input
                  id="d-track"
                  type="text"
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  placeholder="npr. 123456789"
                />
              </div>
            </div>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={
                busy ||
                (courier === order.courier && tracking === order.trackingNumber)
              }
              onClick={() =>
                patch(
                  { courier, trackingNumber: tracking },
                  "Podaci o dostavi snimljeni."
                )
              }
            >
              SNIMI DOSTAVU
            </button>
            {order.shippedAt || order.deliveredAt ? (
              <dl className="adm-dl" style={{ marginTop: 14 }}>
                {order.shippedAt ? (
                  <Row label="Poslano" value={datum(order.shippedAt)} />
                ) : null}
                {order.deliveredAt ? (
                  <Row label="Dostavljeno" value={datum(order.deliveredAt)} />
                ) : null}
              </dl>
            ) : null}
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Ne isporučeno</div>
            <p className="adm-hint" style={{ marginBottom: 10 }}>
              Bilješke dok se rješava problem oko isporuke (kurir zvao, broj
              pogrešan…). Ovo NE mijenja status narudžbe — status mijenjaš
              ručno gore kad znaš kraj priče.
            </p>
            {issueEvents.length > 0 ? (
              <ul className="adm-log" style={{ marginBottom: 14 }}>
                {issueEvents.map((e) => (
                  <li key={e.id}>
                    <time>{datum(e.createdAt)}</time>
                    <b>{e.field}</b>
                    {e.note ? ` — ${e.note}` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="adm-row">
              <div className="adm-field">
                <label htmlFor="iss-reason">Razlog</label>
                <select
                  id="iss-reason"
                  value={issueReason}
                  onChange={(e) => setIssueReason(e.target.value)}
                >
                  {DELIVERY_ISSUE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="adm-field">
              <label htmlFor="iss-note">
                Napomena{" "}
                <span style={{ color: "var(--ink3)", fontWeight: 500 }}>
                  (opcionalno)
                </span>
              </label>
              <textarea
                id="iss-note"
                rows={2}
                value={issueNote}
                onChange={(e) => setIssueNote(e.target.value)}
                placeholder="npr. probala ispravan broj, i dalje se ne javlja"
              />
            </div>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={busy}
              onClick={addIssue}
            >
              DODAJ UPIS
            </button>
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Pogrešno poslano / Zamjena</div>
            {originalOrder ? (
              <p className="adm-hint">
                🔁 Ovo JE zamjena za narudžbu{" "}
                <Link href={`/admin/orders/${originalOrder.id}`}>
                  {originalOrder.orderNumber}
                </Link>{" "}
                (kupcu je tamo greškom poslan pogrešan artikal).
              </p>
            ) : replacementOrder ? (
              <>
                <p className="adm-hint" style={{ marginBottom: 10 }}>
                  ✅ Zamjena napravljena:{" "}
                  <Link href={`/admin/orders/${replacementOrder.id}`}>
                    {replacementOrder.orderNumber}
                  </Link>{" "}
                  ({replacementOrder.quantity}x {replacementOrder.productName}) — ide kroz
                  red za pakovanje kao i svaka druga narudžba.
                </p>
                <Toggle
                  label="Kurir pokupio pogrešan artikal nazad"
                  value={Boolean(order.wrongItemPickedUpAt)}
                  onChange={togglePickedUp}
                />
                <p className="adm-hint" style={{ marginTop: 6 }}>
                  Samo evidencija u sistemu — kurira i dalje ručno zoveš/dogovaraš,
                  softver ga ne poziva.
                </p>
              </>
            ) : zamOpen ? (
              <>
                <p className="adm-hint" style={{ marginBottom: 10 }}>
                  Napravi NOVU narudžbu za ispravan proizvod — 0 KM, kupac ne
                  plaća ponovo (dostavu je već platio). Ide u red za pakovanje
                  i izlazi sa sljedećim izvozom kuriru kao i svaka druga.
                </p>
                <SelectField
                  label="Ispravan proizvod"
                  value={zamProductId}
                  onChange={setZamProductId}
                  options={
                    products.length
                      ? products.map((p) => ({ value: p.id, label: p.naziv }))
                      : [{ value: "", label: "Nema proizvoda" }]
                  }
                />
                <NumberField
                  label="Količina"
                  value={zamQuantity}
                  onChange={setZamQuantity}
                />
                <TextField
                  label="Napomena (opcionalno)"
                  value={zamNote}
                  onChange={setZamNote}
                  placeholder={`Zamjena za narudžbu ${order.orderNumber} (pogrešno poslan artikal).`}
                />
                <div className="adm-modal-foot" style={{ padding: 0 }}>
                  <button
                    type="button"
                    className="adm-btn"
                    disabled={busy}
                    onClick={() => setZamOpen(false)}
                  >
                    OTKAŽI
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={busy}
                    onClick={createReplacement}
                  >
                    NAPRAVI ZAMJENU
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="adm-hint" style={{ marginBottom: 10 }}>
                  Ako je kupcu greškom poslan pogrešan artikal — napravi ovdje
                  zamjensku narudžbu za ispravan proizvod.
                </p>
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={busy}
                  onClick={() => setZamOpen(true)}
                >
                  📦 NAPRAVI ZAMJENU
                </button>
              </>
            )}
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Dodaj proizvod (javio se naknadno)</div>
            {mainOrder ? (
              <p className="adm-hint">
                ➕ Ovo JE dodatak uz narudžbu{" "}
                <Link href={`/admin/orders/${mainOrder.id}`}>
                  {mainOrder.orderNumber}
                </Link>{" "}
                — kupac je ovo zatražio naknadno (Messenger/Viber/telefon).
              </p>
            ) : (
              <>
                <p className="adm-hint" style={{ marginBottom: 10 }}>
                  Kupac se javio preko Messengera/Vibera/telefona i zatražio
                  još nešto na ovu narudžbu. Doda se kao svoja stavka (svoja
                  zarada/nabavna cijena), bez dostave (već naplaćena) — kurir
                  je nosi u ISTOJ pošiljci, otkupnina se automatski sabere.
                </p>
                {addOns.length > 0 ? (
                  <ul className="adm-log" style={{ marginBottom: 14 }}>
                    {addOns.map((a) => (
                      <li key={a.id}>
                        <Link href={`/admin/orders/${a.id}`}>{a.orderNumber}</Link> —{" "}
                        {a.quantity}x {a.productName} ({a.subtotal} KM)
                      </li>
                    ))}
                  </ul>
                ) : null}
                {addOpen ? (
                  <>
                    <SelectField
                      label="Proizvod"
                      value={addProductId}
                      onChange={pickAddProduct}
                      options={
                        products.length
                          ? products.map((p) => ({ value: p.id, label: p.naziv }))
                          : [{ value: "", label: "Nema proizvoda" }]
                      }
                    />
                    <div className="adm-row">
                      <NumberField
                        label="Količina"
                        value={addQuantity}
                        onChange={setAddQuantity}
                      />
                      <NumberField
                        label="Cijena po komadu (KM)"
                        value={addUnitPrice}
                        onChange={setAddUnitPrice}
                      />
                    </div>
                    <SelectField
                      label="Kanal"
                      value={addChannel}
                      onChange={setAddChannel}
                      options={CHANNELS}
                    />
                    <TextField
                      label="Napomena (opcionalno)"
                      value={addNote}
                      onChange={setAddNote}
                    />
                    <div className="adm-modal-foot" style={{ padding: 0 }}>
                      <button
                        type="button"
                        className="adm-btn"
                        disabled={busy}
                        onClick={() => setAddOpen(false)}
                      >
                        OTKAŽI
                      </button>
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary"
                        disabled={busy}
                        onClick={addProduct}
                      >
                        DODAJ PROIZVOD
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={busy}
                    onClick={() => setAddOpen(true)}
                  >
                    ➕ DODAJ PROIZVOD
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div>
          <div className="adm-card">
            <div className="adm-card-title">Marketing — odakle je kupac</div>
            <dl className="adm-dl">
              <Row label="Kanal" value={channelOf(order)} />
              <Row label="UTM source" value={order.utmSource} />
              <Row label="UTM medium" value={order.utmMedium} />
              <Row label="UTM campaign" value={order.utmCampaign} />
              <Row label="UTM content" value={order.utmContent} />
              <Row label="UTM term" value={order.utmTerm} />
              <Row
                label="fbclid"
                value={
                  order.fbclid ? (
                    <span style={{ fontSize: ".78rem", wordBreak: "break-all" }}>
                      {order.fbclid}
                    </span>
                  ) : null
                }
              />
              <Row label="Landing page" value={order.landingPage} />
              <Row
                label="Referrer"
                value={
                  order.referrer ? (
                    <span style={{ fontSize: ".78rem", wordBreak: "break-all" }}>
                      {order.referrer}
                    </span>
                  ) : null
                }
              />
            </dl>
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Sistem</div>
            <dl className="adm-dl">
              <Row
                label="Google Sheet"
                value={
                  order.sheetSynced ? (
                    <span className="adm-sync-ok">✓ Sinhronizovano</span>
                  ) : (
                    <span className="adm-sync-bad">✕ Nije sinhronizovano</span>
                  )
                }
              />
              {order.sheetSyncedAt ? (
                <Row label="Sync datum" value={datum(order.sheetSyncedAt)} />
              ) : null}
              {order.sheetError ? (
                <Row
                  label="Greška"
                  value={
                    <span style={{ fontSize: ".76rem", color: "var(--red)" }}>
                      {order.sheetError}
                    </span>
                  }
                />
              ) : null}
              <Row label="Pokušaja" value={order.sheetAttempts} />
              <Row label="Izvor zapisa" value={order.source} />
            </dl>
            {!order.sheetSynced ? (
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                style={{ marginTop: 12 }}
                disabled={busy}
                onClick={retrySheet}
              >
                ↻ POKUŠAJ PONOVO POSLATI U GOOGLE SHEETS
              </button>
            ) : null}
          </div>

          <div className="adm-card">
            <div className="adm-card-title">Historija izmjena</div>
            <ul className="adm-log">
              {historyEvents.map((e) => (
                <li key={e.id}>
                  <time>
                    {datum(e.createdAt)}
                    {e.actor ? ` · ${e.actor}` : ""}
                  </time>
                  {eventText(e)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
