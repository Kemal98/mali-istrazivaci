"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { datum } from "@/lib/cms/datum";
import {
  ORDER_STATUSES,
  STATUS_CLASS,
  STATUS_COLOR,
  STATUS_ICON,
  STATUS_LABEL,
  type Order,
  type OrderStatus,
} from "@/lib/orders/types";

/**
 * Narudžbe dodane ručno (Messenger/Viber/telefon preko "Narudžba van
 * sajta") idu kroz isti sistem kao web narudžbe — Sheet, A2B izvoz,
 * Zarada — ali se bez ove oznake ne mogu razlikovati pogledom na listu,
 * pa je lako zaboraviti je li nešto već uneseno ili ne.
 */
/** "korpa · 3 stavke" za glavnu, "stavka 2/3" za ostale — iz napomene koju korpa kolekcije upisuje. */
function korpaStavka(o: Order): string {
  const m = /^Kolekcija: .+? · stavka (\d+)\/(\d+)/.exec(o.note);
  if (!m) return "";
  if (o.linkedOrderId) return `stavka ${m[1]}/${m[2]}`;
  const n = Number(m[2]);
  const r = n % 10 === 1 && n % 100 !== 11 ? "stavka" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "stavke" : "stavki";
  return `korpa · ${n} ${r}`;
}

function channelBadge(o: Order) {
  if (o.source !== "manual") return null;
  const label =
    o.utmSource === "messenger"
      ? "📩 Messenger"
      : o.utmSource === "viber"
        ? "💜 Viber"
        : o.utmSource === "telefon"
          ? "☎️ Telefon"
          : "✍️ Ručno";
  return (
    <span className="adm-channel-badge" title="Ručno dodana narudžba (ne sa sajta)">
      {label}
    </span>
  );
}

/**
 * Promjena statusa direktno iz tabele, bez ulaska u narudžbu. Pozadina i
 * ikonica prate trenutni status (iste boje kao badge u mobilnoj kartici i
 * na detalju narudžbe) — cilj je da se stanje vidi pogledom niz tabelu,
 * bez čitanja teksta u svakom redu.
 */
function StatusSelect({
  order,
  onChanged,
}: {
  order: Order;
  onChanged: (o: Order) => void;
}) {
  const [busy, setBusy] = useState(false);
  const color = STATUS_COLOR[order.status];

  async function change(status: OrderStatus) {
    if (status === order.status) return;
    setBusy(true);
    const res = await fetch(`/api/admin/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (data?.order) onChanged(data.order);
  }

  return (
    <select
      className="adm-st-select"
      style={{ background: color.bg, color: color.fg, borderColor: color.bg }}
      value={order.status}
      disabled={busy}
      onChange={(e) => change(e.target.value as OrderStatus)}
      aria-label={`Status narudžbe ${order.orderNumber}`}
    >
      {ORDER_STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_ICON[s]} {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

export default function OrdersTable({
  initial,
  total,
  page,
  perPage,
  pages,
}: {
  initial: Order[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
}) {
  const router = useRouter();
  // Redovi se NE kopiraju u state. Prije je bilo useState(initial), pa je
  // komponenta zadržavala stare narudžbe kad se promijeni filter koji nije
  // bio u `key` propu (npr. filter po proizvodu) — tabela je pokazivala
  // nefiltrirane rezultate. Sada su props izvor istine, a u stateu se drže
  // SAMO narudžbe koje smo lokalno izmijenili (promjena statusa), pa se
  // svaka nova lista sa servera prikaže odmah i tačno.
  const [patched, setPatched] = useState<Record<string, Order>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  // Narudžbe bez poštanskog broja nakon zadnjeg A2B izvoza — admin ih
  // ručno dopiše prije uploada u A2B (vidi X-Missing-Postal-Orders).
  const [missingPostal, setMissingPostal] = useState<string[]>([]);

  const rows = initial.map((o) => patched[o.id] ?? o);

  function patchRow(o: Order) {
    setPatched((m) => ({ ...m, [o.id]: o }));
  }

  // Označeno se računa prema vidljivim redovima — ID-evi iz prethodnog
  // filtera se ignorišu sami, bez dodatnog čišćenja.
  const visibleIds = new Set(rows.map((r) => r.id));
  const selected = selectedIds.filter((id) => visibleIds.has(id));
  const setSelected = setSelectedIds;
  const allSelected = rows.length > 0 && selected.length === rows.length;

  async function bulkStatus(status: OrderStatus) {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/orders/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "status", ids: selected, status }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setSelected([]);
    setMsg(
      res.ok
        ? `Promijenjeno ${data.changed ?? 0} narudžbi na „${STATUS_LABEL[status]}".`
        : data?.error || "Greška."
    );
    router.refresh();
  }

  /** Klik na naziv proizvoda u tabeli = filtriraj po tom proizvodu. */
  function filterByProduct(name: string) {
    const params = new URLSearchParams(window.location.search);
    params.set("product", name);
    params.delete("page");
    router.push(`/admin/orders?${params.toString()}`);
  }

  async function bulkDelete() {
    if (
      !window.confirm(
        `Obrisati ${selected.length} ${selected.length === 1 ? "narudžbu" : "narudžbi"}? Nestaje iz svih statistika (Zarada, Dashboard, pakovanje, A2B izvoz). Ne može se vratiti kroz admin — samo direktno u bazi.`
      )
    )
      return;
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/orders/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", ids: selected }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setSelected([]);
    setMsg(
      res.ok ? `Obrisano ${data.changed ?? 0} narudžbi.` : data?.error || "Greška."
    );
    router.refresh();
  }

  /**
   * Spaja označene narudžbe u jednu (isti kupac naručio nekoliko puta
   * posebno, treba ići kao jedan paket). Najranija postaje glavna i
   * dobije sve stavke, ostale se brišu (vidi mergeOrders u repo.ts).
   */
  async function bulkMerge() {
    const phones = new Set(rows.filter((r) => selected.includes(r.id)).map((r) => r.phoneNormalized));
    const warn =
      phones.size > 1
        ? "Pažnja: označene narudžbe NEMAJU isti broj telefona — sigurno su od istog kupca? "
        : "";
    if (
      !window.confirm(
        `${warn}Spojiti ${selected.length} narudžbi u JEDNU (najranija postaje glavna, ostale se brišu)? Jedna dostava se naplaćuje, ne tri.`
      )
    )
      return;
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/orders/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "merge", ids: selected }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setSelected([]);
    setMsg(
      res.ok
        ? `Spojeno u narudžbu ${data.order?.orderNumber ?? ""}.`
        : data?.error || "Greška."
    );
    router.refresh();
  }

  async function deleteOne(o: Order) {
    if (
      !window.confirm(
        `Obrisati narudžbu ${o.orderNumber} (${o.customerName || "bez imena"})? Nestaje iz svih statistika. Ne može se vratiti kroz admin — samo direktno u bazi.`
      )
    )
      return;
    setBusy(true);
    setMsg("");
    const res = await fetch(`/api/admin/orders/${o.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMsg(data?.error || "Greška pri brisanju.");
      return;
    }
    router.refresh();
  }

  /**
   * A2B tabela SAMO za ručno označene narudžbe (checkbox u tabeli), bez
   * obzira na status/datum filter koji trenutno piše na listi. Izvoz
   * ODMAH prebacuje izvezene narudžbe u "Dostavljena" (vidi route.ts) —
   * admin to po potrebi ručno vrati na "Vraćeno"/"Otkazano".
   */
  async function exportSelected(endpoint: string, fallbackName: string) {
    setBusy(true);
    setMsg("");
    setMissingPostal([]);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selected }),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMsg(data?.error || "Izvoz nije uspio.");
      return;
    }
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const m = disposition.match(/filename="([^"]+)"/);
    const missing = res.headers.get("X-Missing-Postal-Orders") ?? "";
    setMissingPostal(missing ? missing.split(",") : []);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = m?.[1] ?? fallbackName;
    a.click();
    URL.revokeObjectURL(url);
    setSelected([]);
    router.refresh();
  }

  const exportSelectedA2b = () =>
    exportSelected("/api/admin/orders/export-a2b", "a2b-masovni-import.xlsx");
  const exportSelectedPacking = () =>
    exportSelected("/api/admin/orders/export-packing", "za-pakovanje.xlsx");

  async function retrySheet(ids: string[]) {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/orders/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry-sheet", ids }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setSelected([]);
    setMsg(
      res.ok
        ? `Sinhronizovano: ${data.synced ?? 0}, nije uspjelo: ${data.failed ?? 0}.`
        : data?.error || "Greška."
    );
    router.refresh();
  }

  if (rows.length === 0) {
    return (
      <div className="adm-empty" style={{ background: "#fff", borderRadius: 10 }}>
        Nema narudžbi za ove filtere.
      </div>
    );
  }

  return (
    <>
      {msg ? <div className="adm-note adm-note-ok">{msg}</div> : null}
      {missingPostal.length > 0 ? (
        <div className="adm-note adm-note-err">
          <b>Fali poštanski broj</b> za {missingPostal.length}{" "}
          {missingPostal.length === 1 ? "narudžbu" : "narudžbi"} u izvezenom fajlu — dopiši
          ručno prije uploada u A2B: {missingPostal.join(", ")}
        </div>
      ) : null}

      {selected.length > 0 ? (
        <div className="adm-bulk">
          <b>{selected.length} označeno</b>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={busy}
            onClick={() => bulkStatus("CONFIRMED")}
          >
            POTVRĐENO
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={busy}
            onClick={() => bulkStatus("SHIPPED")}
          >
            POSLANO
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-green"
            disabled={busy}
            onClick={() => bulkStatus("DELIVERED")}
          >
            DOSTAVLJENO
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={busy}
            onClick={() => bulkStatus("RETURNED")}
          >
            VRAĆENO
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-danger"
            disabled={busy}
            onClick={() => bulkStatus("CANCELLED")}
          >
            OTKAZANO
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={busy}
            onClick={() => retrySheet(selected)}
          >
            ↻ SHEETS SYNC
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-primary"
            disabled={busy}
            onClick={exportSelectedA2b}
          >
            📦 A2B TABELA ({selected.length})
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={busy}
            onClick={exportSelectedPacking}
          >
            📋 ZA PAKOVANJE ({selected.length})
          </button>
          {selected.length >= 2 ? (
            <button
              type="button"
              className="adm-btn adm-btn-sm"
              disabled={busy}
              onClick={bulkMerge}
            >
              🔗 SPOJI U JEDAN PAKET
            </button>
          ) : null}
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-danger"
            disabled={busy}
            onClick={bulkDelete}
          >
            🗑 OBRIŠI
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            onClick={() => setSelected([])}
          >
            ODZNAČI
          </button>
        </div>
      ) : null}

      {/* desktop: tabela — namjerno malo kolona i prava mreža (kao Excel),
          spojeno šta se moglo (Kol. uz Proizvod, Kurir naplati ispod
          Vrijednosti) da je lakše čitati u prolazu. Kurir/tracking je i
          dalje na detalju narudžbe, samo ne zauzima svoju kolonu ovdje. */}
      <div className="adm-table-wrap adm-order-table-wrap">
        <table className="adm-table adm-table-grid" style={{ minWidth: 980 }}>
          <thead>
            <tr>
              <th style={{ width: 34 }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  aria-label="Označi sve"
                  onChange={(e) =>
                    setSelected(e.target.checked ? rows.map((r) => r.id) : [])
                  }
                />
              </th>
              <th>Narudžba</th>
              <th>Datum</th>
              <th>Kupac</th>
              <th>Telefon</th>
              <th>Grad</th>
              <th>Proizvod</th>
              <th style={{ textAlign: "right" }}>Vrijednost</th>
              <th>Status</th>
              <th style={{ width: 40 }} title="Google Sheets">
                📋
              </th>
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const color = STATUS_COLOR[o.status];
              return (
              <tr key={o.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={selected.includes(o.id)}
                    aria-label={`Označi ${o.orderNumber}`}
                    onChange={(e) =>
                      setSelected((s) =>
                        e.target.checked
                          ? [...s, o.id]
                          : s.filter((x) => x !== o.id)
                      )
                    }
                  />
                </td>
                {/* obojena traka lijevo = status, vidi se i bez čitanja */}
                <td style={{ boxShadow: `inset 3px 0 0 0 ${color.fg}` }}>
                  <Link href={`/admin/orders/${o.id}`}>
                    <b>{o.orderNumber}</b>
                  </Link>
                  {korpaStavka(o) ? (
                    <div
                      className="adm-hint"
                      style={{ fontSize: "0.72rem" }}
                      title="Narudžba iz korpe kolekcije — sve stavke su JEDNA narudžba i jedna pošiljka (A2B izvoz ih spaja)."
                    >
                      🛒 {korpaStavka(o)}
                    </div>
                  ) : o.linkedOrderId ? (
                    <div
                      className="adm-hint"
                      style={{ fontSize: "0.72rem" }}
                      title="Cross-sell dodatak uz drugu narudžbu — A2B izvoz ih spaja u jednu pošiljku."
                    >
                      🔗 dodatak
                    </div>
                  ) : null}
                </td>
                <td className="adm-hint" style={{ whiteSpace: "nowrap" }}>
                  {datum(o.createdAt)}
                </td>
                <td>
                  {o.customerName || "—"}
                  {channelBadge(o)}
                </td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <a className="adm-tel" href={`tel:${o.phone.replace(/\s/g, "")}`}>
                    {o.phone || "—"}
                  </a>
                </td>
                <td>{o.city || "—"}</td>
                <td style={{ maxWidth: 190 }}>
                  {/* klik na naziv filtrira listu po tom proizvodu */}
                  <button
                    type="button"
                    className="adm-cell-link"
                    title={`Prikaži samo: ${o.productName}`}
                    onClick={() => filterByProduct(o.productName)}
                  >
                    {o.productName}
                  </button>
                  {/* Spojena narudžba (mergeOrders) već ima "1x A, 2x B" u
                      productName — "× ukupno" bi tu samo zbunio. */}
                  {o.quantity > 1 && !o.productName.includes(", ") ? (
                    <span className="adm-hint"> × {o.quantity}</span>
                  ) : null}
                </td>
                {/* vrijednost proizvoda = prihod, glavni broj; kurir naplati
                    (sa dostavom) ide sitnije ispod, nije zarada */}
                <td style={{ textAlign: "right" }}>
                  <b>{o.subtotal} KM</b>
                  <div className="adm-hint" style={{ fontSize: "0.72rem" }}>
                    kurir {o.totalPrice} KM
                  </div>
                </td>
                <td>
                  <StatusSelect order={o} onChanged={patchRow} />
                </td>
                <td style={{ textAlign: "center" }}>
                  {o.sheetSynced ? (
                    <span className="adm-sync-ok" title="Upisano u Google Sheet">
                      ✓
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="adm-sync-retry"
                      title={o.sheetError || "Nije sinhronizovano — klikni za ponovni pokušaj"}
                      disabled={busy}
                      onClick={() => retrySheet([o.id])}
                    >
                      ↻
                    </button>
                  )}
                </td>
                <td style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    className="adm-sync-retry"
                    title="Obriši narudžbu"
                    disabled={busy}
                    onClick={() => deleteOne(o)}
                  >
                    🗑
                  </button>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* mobilni: kartice */}
      <div className="adm-order-cards">
        {rows.map((o) => (
          <div className="adm-order-card" key={o.id}>
            <div className="adm-order-card-top">
              <Link href={`/admin/orders/${o.id}`}>{o.orderNumber}</Link>
              <span className={`adm-st ${STATUS_CLASS[o.status]}`}>
                {STATUS_ICON[o.status]} {STATUS_LABEL[o.status]}
              </span>
            </div>
            <div className="adm-order-card-row">
              <span>Kupac</span>
              <b>
                {o.customerName || "—"}
                {channelBadge(o)}
              </b>
            </div>
            <div className="adm-order-card-row">
              <span>Telefon</span>
              <a className="adm-tel" href={`tel:${o.phone.replace(/\s/g, "")}`}>
                {o.phone || "—"}
              </a>
            </div>
            <div className="adm-order-card-row">
              <span>Grad</span>
              <b>{o.city || "—"}</b>
            </div>
            <div className="adm-order-card-row">
              <span>Artikal</span>
              <b style={{ textAlign: "right" }}>
                {o.productName.includes(", ")
                  ? o.productName
                  : `${o.productName} × ${o.quantity}`}
              </b>
            </div>
            <div className="adm-order-card-row">
              <span>Proizvod</span>
              <b>{o.subtotal} KM</b>
            </div>
            <div className="adm-order-card-row">
              <span>Kurir naplati</span>
              <span>{o.totalPrice} KM</span>
            </div>
            <div className="adm-order-card-row">
              <span>Datum</span>
              <span>{datum(o.createdAt)}</span>
            </div>
            <div className="adm-order-card-actions">
              <StatusSelect order={o} onChanged={patchRow} />
              {!o.sheetSynced ? (
                <button
                  type="button"
                  className="adm-btn adm-btn-sm adm-btn-danger"
                  disabled={busy}
                  onClick={() => retrySheet([o.id])}
                >
                  ↻ SHEETS
                </button>
              ) : null}
              <Link className="adm-btn adm-btn-sm" href={`/admin/orders/${o.id}`}>
                DETALJI
              </Link>
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-danger"
                disabled={busy}
                onClick={() => deleteOne(o)}
              >
                🗑 OBRIŠI
              </button>
            </div>
          </div>
        ))}
      </div>

      <Pager page={page} pages={pages} total={total} perPage={perPage} />
    </>
  );
}

function Pager({
  page,
  pages,
  total,
  perPage,
}: {
  page: number;
  pages: number;
  total: number;
  perPage: number;
}) {
  const router = useRouter();

  function go(p: number) {
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(p));
    router.push(`/admin/orders?${params.toString()}`);
  }

  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  return (
    <div className="adm-pager">
      <span>
        Prikazano {from}–{to} od {total}
      </span>
      <div className="adm-pager-btns">
        <button
          type="button"
          className="adm-btn adm-btn-sm"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          ← PRETHODNA
        </button>
        <span style={{ padding: "0 6px" }}>
          {page} / {pages}
        </span>
        <button
          type="button"
          className="adm-btn adm-btn-sm"
          disabled={page >= pages}
          onClick={() => go(page + 1)}
        >
          SLJEDEĆA →
        </button>
      </div>
    </div>
  );
}
