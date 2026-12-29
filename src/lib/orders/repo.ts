import { newId, nowIso, sql } from "@/lib/cms/db";
import { consumeFifo, reassignConsumption, reverseConsumption } from "@/lib/nabavke/consume";
import { mergeCostSnapshots } from "./cost";
import { normalizePhone } from "./phone";
import {
  isOrderStatus,
  DELIVERY_RESOLVED_STATUSES,
  type Customer,
  type DeliveryIssueReason,
  type DuplicateOrderGroup,
  type Order,
  type OrderEvent,
  type OrderStatus,
  type SameDayOrderGroup,
} from "./types";

type Row = Record<string, unknown>;

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

function rowToOrder(r: Row): Order {
  return {
    id: s(r.id),
    orderNumber: s(r.order_number),
    createdAt: s(r.created_at),
    updatedAt: s(r.updated_at),

    customerName: s(r.customer_name),
    phone: s(r.phone),
    phoneNormalized: s(r.phone_normalized),
    email: s(r.email),
    city: s(r.city),
    address: s(r.address),
    postalCode: s(r.postal_code),
    note: s(r.note),

    productId: r.product_id ? s(r.product_id) : null,
    productName: s(r.product_name),
    quantity: n(r.quantity),
    unitPrice: n(r.unit_price),
    bundleLabel: s(r.bundle_label),

    subtotal: n(r.subtotal),
    shippingPrice: n(r.shipping_price),
    discount: n(r.discount),
    totalPrice: n(r.total_price),

    costPrice: n(r.cost_price),
    costTotal: n(r.cost_total),

    paymentMethod: s(r.payment_method),
    status: (isOrderStatus(r.status) ? r.status : "NEW") as OrderStatus,

    courier: s(r.courier),
    trackingNumber: s(r.tracking_number),
    shippingStatus: s(r.shipping_status),
    shippedAt: r.shipped_at ? s(r.shipped_at) : null,
    deliveredAt: r.delivered_at ? s(r.delivered_at) : null,

    utmSource: s(r.utm_source),
    utmMedium: s(r.utm_medium),
    utmCampaign: s(r.utm_campaign),
    utmContent: s(r.utm_content),
    utmTerm: s(r.utm_term),
    fbclid: s(r.fbclid),
    landingPage: s(r.landing_page),
    referrer: s(r.referrer),

    sheetSynced: Boolean(r.sheet_synced),
    sheetSyncedAt: r.sheet_synced_at ? s(r.sheet_synced_at) : null,
    sheetError: s(r.sheet_error),
    sheetAttempts: n(r.sheet_attempts),

    source: s(r.source),

    linkedOrderId: s(r.linked_order_id),
    kolekcija: s(r.kolekcija),

    replacesOrderId: s(r.replaces_order_id),
    wrongItemPickedUpAt: r.wrong_item_picked_up_at ? s(r.wrong_item_picked_up_at) : null,
  };
}

function rowToEvent(r: Row): OrderEvent {
  return {
    id: s(r.id),
    orderId: s(r.order_id),
    createdAt: s(r.created_at),
    kind: s(r.kind),
    field: s(r.field),
    oldValue: s(r.old_value),
    newValue: s(r.new_value),
    actor: s(r.actor),
    note: s(r.note),
  };
}

/* ------------------------------ upis ------------------------------ */

export interface InsertOrderRow {
  customerName: string;
  phone: string;
  email?: string;
  city: string;
  address: string;
  postalCode?: string;
  note?: string;
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  /** Naziv izabranog paketa — "" ako narudžba nije iz paketne ponude. */
  bundleLabel?: string;
  subtotal: number;
  shippingPrice: number;
  discount?: number;
  totalPrice: number;
  /** Fotografija nabavne cijene po komadu (0 = nepoznato). */
  costPrice?: number;
  costTotal?: number;
  paymentMethod?: string;
  status?: OrderStatus;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  landingPage?: string;
  referrer?: string;
  idempotencyKey?: string | null;
  importHash?: string | null;
  clientIp?: string;
  source?: string;
  createdAt?: string;
  /**
   * Za uvezene narudžbe: one su VEĆ u Google Sheetu (odatle i dolaze),
   * pa se odmah označe kao sinhronizovane — inače bi admin prikazivao
   * lažno upozorenje "N narudžbi nije sinhronizovano".
   */
  sheetSynced?: boolean;
  /** id GLAVNE narudžbe ako je ovo cross-sell dodatak uz nju (vidi createOrder u service.ts). */
  linkedOrderId?: string;
  /** id ORIGINALNE narudžbe ako je ovo zamjena za pogrešno poslan artikal (vidi createReplacementOrder u service.ts). */
  replacesOrderId?: string;
}

export async function getOrderByIdempotencyKey(
  key: string
): Promise<Order | null> {
  if (!key) return null;
  const rows = await sql()<Row[]>`
    SELECT * FROM orders WHERE idempotency_key = ${key} LIMIT 1`;
  return rows[0] ? rowToOrder(rows[0]) : null;
}

export async function getOrderByImportHash(hash: string): Promise<Order | null> {
  if (!hash) return null;
  const rows = await sql()<Row[]>`
    SELECT * FROM orders WHERE import_hash = ${hash} LIMIT 1`;
  return rows[0] ? rowToOrder(rows[0]) : null;
}

/**
 * Upisuje narudžbu. Broj narudžbe (MI-000001) generiše Postgres sequence
 * unutar samog INSERT-a — dvije paralelne narudžbe ne mogu dobiti isti
 * broj. ON CONFLICT DO NOTHING pokriva slučaj kad dva requesta sa istim
 * idempotency ključem stignu u isto vrijeme.
 */
export async function insertOrder(input: InsertOrderRow): Promise<Order> {
  const id = newId("ord");
  const ts = input.createdAt || nowIso();

  const rows = await sql()<Row[]>`
    INSERT INTO orders (
      id, order_number, created_at, updated_at,
      customer_name, phone, phone_normalized, email, city, address,
      postal_code, note,
      product_id, product_name, quantity, unit_price, bundle_label,
      subtotal, shipping_price, discount, total_price,
      cost_price, cost_total,
      payment_method, status,
      utm_source, utm_medium, utm_campaign, utm_content, utm_term,
      fbclid, landing_page, referrer,
      idempotency_key, import_hash, client_ip, source,
      sheet_synced, sheet_synced_at, linked_order_id, replaces_order_id
    ) VALUES (
      ${id},
      'MI-' || lpad(nextval('orders_number_seq')::text, 6, '0'),
      ${ts}, ${ts},
      ${input.customerName}, ${input.phone}, ${normalizePhone(input.phone)},
      ${input.email ?? ""}, ${input.city}, ${input.address},
      ${input.postalCode ?? ""}, ${input.note ?? ""},
      ${input.productId ?? null}, ${input.productName}, ${input.quantity},
      ${input.unitPrice}, ${input.bundleLabel ?? ""},
      ${input.subtotal}, ${input.shippingPrice}, ${input.discount ?? 0},
      ${input.totalPrice},
      ${input.costPrice ?? 0}, ${input.costTotal ?? 0},
      ${input.paymentMethod ?? "pouzecem"}, ${input.status ?? "NEW"},
      ${input.utmSource ?? ""}, ${input.utmMedium ?? ""},
      ${input.utmCampaign ?? ""}, ${input.utmContent ?? ""},
      ${input.utmTerm ?? ""},
      ${input.fbclid ?? ""}, ${input.landingPage ?? ""}, ${input.referrer ?? ""},
      ${input.idempotencyKey ?? null}, ${input.importHash ?? null},
      ${input.clientIp ?? ""}, ${input.source ?? "web"},
      ${input.sheetSynced ?? false},
      ${input.sheetSynced ? ts : null},
      ${input.linkedOrderId ?? ""}, ${input.replacesOrderId ?? ""}
    )
    ON CONFLICT DO NOTHING
    RETURNING *`;

  if (rows[0]) {
    const order = rowToOrder(rows[0]);
    await addEvent(order.id, {
      kind: "created",
      newValue: order.status,
      actor: input.source === "import" ? "import" : "kupac",
    });
    return order;
  }

  // Konflikt: neko je u međuvremenu upisao isti ključ — vrati postojeću
  const existing =
    (input.idempotencyKey
      ? await getOrderByIdempotencyKey(input.idempotencyKey)
      : null) ??
    (input.importHash ? await getOrderByImportHash(input.importHash) : null);

  if (existing) return existing;
  throw new Error("Narudžba nije upisana (konflikt bez postojećeg zapisa).");
}

/* ------------------------------ audit log ------------------------------ */

export async function addEvent(
  orderId: string,
  e: {
    kind: string;
    field?: string;
    oldValue?: string;
    newValue?: string;
    actor?: string;
    note?: string;
  }
) {
  await sql()`
    INSERT INTO order_events
      (id, order_id, created_at, kind, field, old_value, new_value, actor, note)
    VALUES (
      ${newId("evt")}, ${orderId}, ${nowIso()}, ${e.kind},
      ${e.field ?? ""}, ${e.oldValue ?? ""}, ${e.newValue ?? ""},
      ${e.actor ?? "admin"}, ${e.note ?? ""}
    )`;
}

export async function listEvents(orderId: string): Promise<OrderEvent[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM order_events WHERE order_id = ${orderId}
     ORDER BY created_at ASC`;
  return rows.map(rowToEvent);
}

/* ------------------------------ "Ne isporučeno" log ------------------------------ */
// Bilješke dok se rješava problem oko isporuke (kurir zvao, broj
// pogrešan…) — potpuno odvojeno od statusa narudžbe (status i dalje
// mijenja admin ručno). Čuva se kao order_events red kind="delivery_issue",
// field=razlog, note=slobodan tekst — isti mehanizam kao ostatak audit
// loga, nema potrebe za posebnom tabelom.

export async function addDeliveryIssue(
  orderId: string,
  reason: DeliveryIssueReason,
  note: string
): Promise<void> {
  await addEvent(orderId, { kind: "delivery_issue", field: reason, note });
}

export interface OpenDeliveryIssue {
  order: Order;
  /** Zadnji upis u logu — da se na listi vidi "šta se dešava" bez klikanja u narudžbu. */
  latestReason: string;
  latestNote: string;
  latestAt: string;
}

/**
 * Narudžbe koje imaju bar jedan upis u "Ne isporučeno" logu I čiji status
 * još nije Dostavljena/Vraćena/Otkazana — čim status postane jedan od ta
 * tri, narudžba automatski nestaje sa liste (nema posebnog "riješeno"
 * dugmeta, status je dovoljan signal). Uz svaku narudžbu ide i njen
 * ZADNJI upis (DISTINCT ON po order_id, najnoviji prvi).
 */
export async function listOpenDeliveryIssues(): Promise<OpenDeliveryIssue[]> {
  const db = sql();
  const rows = await db<Row[]>`
    SELECT o.*, latest.field AS issue_field, latest.note AS issue_note,
           latest.created_at AS issue_created_at
      FROM orders o
      INNER JOIN LATERAL (
        SELECT field, note, created_at FROM order_events
         WHERE order_id = o.id AND kind = 'delivery_issue'
         ORDER BY created_at DESC LIMIT 1
      ) latest ON true
     WHERE o.deleted_at IS NULL AND o.status NOT IN ${db(DELIVERY_RESOLVED_STATUSES)}
     ORDER BY latest.created_at DESC`;
  return rows.map((r) => ({
    order: rowToOrder(r),
    latestReason: s(r.issue_field),
    latestNote: s(r.issue_note),
    latestAt: s(r.issue_created_at),
  }));
}

/* ------------------------------ čitanje ------------------------------ */

export async function getOrder(id: string): Promise<Order | null> {
  const rows = await sql()<Row[]>`
    SELECT * FROM orders WHERE id = ${id} AND deleted_at IS NULL LIMIT 1`;
  return rows[0] ? rowToOrder(rows[0]) : null;
}

export type OrderSort = "newest" | "oldest" | "highest" | "lowest";

export interface OrderFilters {
  search?: string;
  status?: OrderStatus | "ALL";
  /** Više statusa odjednom (npr. A2B izvoz: Nova + Potvrđena) — ako je zadano, ima prednost nad `status`. */
  statusIn?: OrderStatus[];
  from?: string;
  to?: string;
  product?: string;
  city?: string;
  unsyncedOnly?: boolean;
}

export interface ListOrdersOptions extends OrderFilters {
  sort?: OrderSort;
  page?: number;
  perPage?: number;
}

/** Sastavi WHERE dio — koristi ga i lista i export i statistika. */
function buildWhere(f: OrderFilters) {
  const db = sql();
  const parts = [db`deleted_at IS NULL`];

  if (f.statusIn && f.statusIn.length) parts.push(db`status IN ${db(f.statusIn)}`);
  else if (f.status && f.status !== "ALL") parts.push(db`status = ${f.status}`);
  if (f.from) parts.push(db`created_at >= ${f.from}`);
  if (f.to) parts.push(db`created_at <= ${f.to}`);
  if (f.product) parts.push(db`product_name = ${f.product}`);
  if (f.city) parts.push(db`lower(city) = ${f.city.toLowerCase()}`);
  if (f.unsyncedOnly) parts.push(db`sheet_synced = false`);

  const q = f.search?.trim();
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    const digits = normalizePhone(q);
    // pretraga: broj narudžbe, ime, grad, adresa + telefon (normalizovan,
    // pa "061 123 456" i "+38761123456" nađu isti zapis)
    parts.push(
      digits
        ? db`(lower(order_number) LIKE ${like}
              OR lower(customer_name) LIKE ${like}
              OR lower(city) LIKE ${like}
              OR lower(address) LIKE ${like}
              OR phone_normalized LIKE ${"%" + digits + "%"})`
        : db`(lower(order_number) LIKE ${like}
              OR lower(customer_name) LIKE ${like}
              OR lower(city) LIKE ${like}
              OR lower(address) LIKE ${like})`
    );
  }

  return parts.reduce((a, b) => db`${a} AND ${b}`);
}

export interface ListOrdersResult {
  orders: Order[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
}

export async function listOrders(
  opts: ListOrdersOptions = {}
): Promise<ListOrdersResult> {
  const db = sql();
  const where = buildWhere(opts);

  const perPage = [25, 50, 100].includes(Number(opts.perPage))
    ? Number(opts.perPage)
    : 25;
  const page = Math.max(1, Number(opts.page) || 1);
  const offset = (page - 1) * perPage;

  const order =
    opts.sort === "oldest"
      ? db`created_at ASC`
      : opts.sort === "highest"
        ? db`total_price DESC, created_at DESC`
        : opts.sort === "lowest"
          ? db`total_price ASC, created_at DESC`
          : db`created_at DESC`;

  const countRows = await db<Row[]>`
    SELECT COUNT(*) AS c FROM orders WHERE ${where}`;
  const total = n(countRows[0]?.c);

  const rows = await db<Row[]>`
    SELECT * FROM orders WHERE ${where}
     ORDER BY ${order}
     LIMIT ${perPage} OFFSET ${offset}`;

  return {
    orders: rows.map(rowToOrder),
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/**
 * Sve narudžbe koje odgovaraju filteru — za CSV/A2B export (bez
 * paginacije). Redom kako su naručene (najstarija prva) — admin kod A2B
 * izvoza ide redom odozgo prema dolje (briše/kombinuje po potrebi), pa
 * mora biti hronološki, ne najnovije prvo kao na listi u adminu.
 */
export async function listOrdersForExport(
  f: OrderFilters,
  limit = 10000
): Promise<Order[]> {
  const db = sql();
  const rows = await db<Row[]>`
    SELECT * FROM orders WHERE ${buildWhere(f)}
     ORDER BY created_at ASC LIMIT ${limit}`;
  return rows.map(rowToOrder);
}

/**
 * Tačno izabrane narudžbe (po ID-u) — za ručno označen A2B izvoz.
 * Hronološki (najstarija prva), isto kao listOrdersForExport.
 */
export async function listOrdersByIds(ids: string[]): Promise<Order[]> {
  if (!ids.length) return [];
  const db = sql();
  const rows = await db<Row[]>`
    SELECT * FROM orders WHERE deleted_at IS NULL AND id IN ${db(ids)}
     ORDER BY created_at ASC`;
  return rows.map(rowToOrder);
}

/**
 * Cross-sell dodaci (vidi products.upsell_* u cms/schema.sql) koji su
 * vezani za neku od ovih GLAVNIH narudžbi — za exportSelection.ts, da se
 * par glavna+dodatak uvijek izvozi zajedno (vidi a2bExport.ts, zašto je
 * to bitno za otkupninu).
 */
export async function listLinkedOrders(primaryIds: string[]): Promise<Order[]> {
  if (!primaryIds.length) return [];
  const db = sql();
  const rows = await db<Row[]>`
    SELECT * FROM orders WHERE deleted_at IS NULL AND linked_order_id IN ${db(primaryIds)}
     ORDER BY created_at ASC`;
  return rows.map(rowToOrder);
}

/**
 * Zamjenska narudžba napravljena za ovu (vidi createReplacementOrder u
 * service.ts) — null ako još nije napravljena. Uzima najnoviju ako ih
 * ima više (ne bi trebalo, ali nije zabranjeno probati ponovo).
 */
export async function getReplacementOrder(originalId: string): Promise<Order | null> {
  const rows = await sql()<Row[]>`
    SELECT * FROM orders
     WHERE deleted_at IS NULL AND replaces_order_id = ${originalId}
     ORDER BY created_at DESC LIMIT 1`;
  return rows[0] ? rowToOrder(rows[0]) : null;
}

/**
 * Evidencija da je kurir pokupio pogrešan artikal nazad — SAMO upis,
 * ne poziva kurira (vidi komentar uz kolonu u schema.sql). Prebacivanje
 * (toggle): picked=true upiše sadašnje vrijeme, picked=false ga obriše.
 */
export async function setWrongItemPickedUp(
  id: string,
  picked: boolean,
  actor = "admin"
): Promise<Order | null> {
  const cur = await getOrder(id);
  if (!cur) return null;

  const ts = picked ? nowIso() : null;
  await sql()`
    UPDATE orders SET wrong_item_picked_up_at = ${ts}, updated_at = ${nowIso()}
     WHERE id = ${id}`;

  await addEvent(id, {
    kind: "field",
    field: "wrong_item_picked_up_at",
    oldValue: cur.wrongItemPickedUpAt ?? "",
    newValue: ts ?? "",
    actor,
  });

  return getOrder(id);
}

/** Vrijednosti za dropdown filtere (proizvodi i gradovi koji stvarno postoje). */
export async function listFilterOptions(): Promise<{
  products: string[];
  cities: string[];
}> {
  const db = sql();
  // NAMJERNO sekvencijalno, ne Promise.all. Pool ima malo konekcija
  // (serverless), a uz veći broj paralelnih upita se dešavalo da jedan
  // upit ostane zaglavljen u redu i nikad ne dobije konekciju. Upiti su
  // pojedinačno ~50ms, pa sekvencijalno ne pravi razliku u brzini.
  const prods = await db<Row[]>`
    SELECT DISTINCT product_name AS v FROM orders
     WHERE deleted_at IS NULL AND product_name <> ''
     ORDER BY v`;
  const cities = await db<Row[]>`
    SELECT DISTINCT city AS v FROM orders
     WHERE deleted_at IS NULL AND city <> ''
     ORDER BY v`;
  return {
    products: prods.map((r) => s(r.v)),
    cities: cities.map((r) => s(r.v)),
  };
}

/* ------------------------------- kupci ------------------------------- */

function rowToCustomer(r: Row): Customer {
  return {
    phoneNormalized: s(r.phone_normalized),
    customerName: s(r.customer_name),
    phone: s(r.phone),
    city: s(r.city),
    ordersCount: n(r.orders_count),
    deliveredCount: n(r.delivered_count),
    totalSpent: Math.round(n(r.total_spent) * 100) / 100,
    lastOrderAt: s(r.last_order_at),
  };
}

export type CustomerSort = "recent" | "spent" | "orders";

export interface ListCustomersOptions {
  search?: string;
  sort?: CustomerSort;
  page?: number;
  perPage?: number;
}

export interface ListCustomersResult {
  customers: Customer[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
}

/**
 * Jedan red po kupcu (grupisano po phone_normalized — vidi Customer u
 * types.ts), agregirano iz svih njegovih narudžbi. Ime/telefon/grad su
 * iz NAJNOVIJE narudžbe (array_agg ... ORDER BY created_at DESC, [1]).
 */
export async function listCustomers(
  opts: ListCustomersOptions = {}
): Promise<ListCustomersResult> {
  const db = sql();
  const perPage = [25, 50, 100].includes(Number(opts.perPage))
    ? Number(opts.perPage)
    : 25;
  const page = Math.max(1, Number(opts.page) || 1);
  const offset = (page - 1) * perPage;

  const order =
    opts.sort === "recent"
      ? db`last_order_at DESC`
      : opts.sort === "orders"
        ? db`orders_count DESC, total_spent DESC`
        : db`total_spent DESC, orders_count DESC`;

  const q = opts.search?.trim();
  const searchWhere = q
    ? db`AND (lower(customer_name) LIKE ${`%${q.toLowerCase()}%`}
          OR lower(city) LIKE ${`%${q.toLowerCase()}%`}
          OR phone_normalized LIKE ${`%${normalizePhone(q)}%`})`
    : db``;

  const agg = db`
    SELECT
      phone_normalized,
      (array_agg(customer_name ORDER BY created_at DESC))[1] AS customer_name,
      (array_agg(phone ORDER BY created_at DESC))[1] AS phone,
      (array_agg(city ORDER BY created_at DESC))[1] AS city,
      COUNT(*) AS orders_count,
      COUNT(*) FILTER (WHERE status = 'DELIVERED') AS delivered_count,
      COALESCE(SUM(total_price) FILTER (WHERE status = 'DELIVERED'), 0) AS total_spent,
      MAX(created_at) AS last_order_at
    FROM orders
    WHERE deleted_at IS NULL AND phone_normalized <> ''
    GROUP BY phone_normalized`;

  const countRows = await db<Row[]>`
    SELECT COUNT(*) AS c FROM (${agg}) x WHERE 1=1 ${searchWhere}`;
  const total = n(countRows[0]?.c);

  const rows = await db<Row[]>`
    SELECT * FROM (${agg}) x WHERE 1=1 ${searchWhere}
     ORDER BY ${order}
     LIMIT ${perPage} OFFSET ${offset}`;

  return {
    customers: rows.map(rowToCustomer),
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
  };
}

export interface CustomerNameMatch {
  ordersCount: number;
  lastOrderAt: string;
}

/**
 * Indeks "ime → broj narudžbi" preko SVIH kupaca (sve vrijeme), ključ
 * je normalizovano ime (trim+lowercase). Namjena: Messenger/Instagram
 * poruke nose samo ime (ne telefon), pa je ovo jedini praktičan način
 * da se u adminu pokaže "ova osoba je već naručivala" uz tu poruku —
 * nije 100% pouzdano (ime na Messengeru i ime pri narudžbi mogu malo
 * da se razlikuju), ali je najbolja dostupna veza.
 */
export async function listCustomerNameIndex(): Promise<Map<string, CustomerNameMatch>> {
  const rows = await sql()<Row[]>`
    SELECT customer_name, COUNT(*) AS c, MAX(created_at) AS last
      FROM orders
     WHERE deleted_at IS NULL AND customer_name <> ''
     GROUP BY customer_name`;

  const map = new Map<string, CustomerNameMatch>();
  for (const r of rows) {
    const key = s(r.customer_name).trim().toLowerCase();
    if (!key) continue;
    const prev = map.get(key);
    const c = n(r.c);
    const last = s(r.last);
    if (!prev) {
      map.set(key, { ordersCount: c, lastOrderAt: last });
    } else {
      map.set(key, {
        ordersCount: prev.ordersCount + c,
        lastOrderAt: last > prev.lastOrderAt ? last : prev.lastOrderAt,
      });
    }
  }
  return map;
}

/**
 * Narudžbe koje sumnjamo da su greškom duplirane: isti kupac (po broju
 * telefona, ne po imenu — ime se zna malo razlikovati od narudžbe do
 * narudžbe), isti proizvod, naručeno 2+ puta unutar 7 dana. Računaju se
 * SAMO narudžbe koje još nisu poslane (Nova/Potvrđena/Pakovanje) — čim
 * je nešto već poslano/dostavljeno/otkazano/vraćeno, kasno je da se
 * kupac kontaktira "prije slanja", pa grupa sama nestane sa liste.
 */
export async function listSuspectedDuplicates(): Promise<DuplicateOrderGroup[]> {
  const db = sql();
  const dupStatuses: OrderStatus[] = ["NEW", "CONFIRMED", "PACKING"];
  const rows = await db<Row[]>`
    WITH flagged AS (
      SELECT phone_normalized, lower(trim(product_name)) AS pname
        FROM orders
       WHERE deleted_at IS NULL AND phone_normalized <> ''
         AND status IN ${db(dupStatuses)}
       GROUP BY phone_normalized, lower(trim(product_name))
      HAVING COUNT(*) >= 2
         AND MAX(created_at::timestamptz) - MIN(created_at::timestamptz) <= INTERVAL '7 days'
    )
    SELECT o.id, o.order_number, o.customer_name, o.phone, o.phone_normalized,
           o.product_name, o.created_at, o.status
      FROM orders o
      JOIN flagged f
        ON f.phone_normalized = o.phone_normalized
       AND f.pname = lower(trim(o.product_name))
     WHERE o.deleted_at IS NULL AND o.status IN ${db(dupStatuses)}
     ORDER BY o.phone_normalized, o.product_name, o.created_at`;

  const groups = new Map<string, DuplicateOrderGroup>();
  for (const r of rows) {
    const key = `${r.phone_normalized}|${s(r.product_name).trim().toLowerCase()}`;
    const g = groups.get(key) ?? {
      phoneNormalized: s(r.phone_normalized),
      phone: s(r.phone),
      productName: s(r.product_name),
      orders: [],
    };
    g.orders.push({
      id: s(r.id),
      orderNumber: s(r.order_number),
      customerName: s(r.customer_name),
      createdAt: s(r.created_at),
      status: (r.status as OrderStatus) ?? "NEW",
    });
    groups.set(key, g);
  }
  return [...groups.values()];
}

/**
 * Isti broj telefona, 2+ narudžbe ISTI kalendarski dan (Sarajevo) koje
 * još nisu poslane — admin ih vidi na vrhu Narudžbi i spoji u jedan paket
 * jednim klikom (mergeOrders). Samo zadnja 3 dana: starije su u praksi
 * već poslane, iako im status često ostane "Nova".
 */
export async function listSameDayOrderGroups(): Promise<SameDayOrderGroup[]> {
  const db = sql();
  const active: OrderStatus[] = ["NEW", "CONFIRMED", "PACKING"];
  const rows = await db<Row[]>`
    WITH o AS (
      SELECT *, ((created_at::timestamptz) AT TIME ZONE 'Europe/Sarajevo')::date AS day
        FROM orders
       WHERE deleted_at IS NULL AND phone_normalized <> ''
         AND status IN ${db(active)}
         AND created_at::timestamptz >= now() - INTERVAL '3 days'
    ), g AS (
      SELECT phone_normalized, day FROM o GROUP BY 1, 2 HAVING COUNT(*) >= 2
    )
    SELECT o.*, to_char(o.day, 'YYYY-MM-DD') AS day_str
      FROM o JOIN g USING (phone_normalized, day)
     ORDER BY o.day DESC, o.phone_normalized, o.created_at`;

  const groups = new Map<string, SameDayOrderGroup>();
  for (const r of rows) {
    const key = `${r.phone_normalized}|${r.day_str}`;
    const g = groups.get(key) ?? {
      phoneNormalized: s(r.phone_normalized),
      phone: s(r.phone),
      customerName: s(r.customer_name),
      day: s(r.day_str),
      orders: [],
    };
    g.orders.push({
      id: s(r.id),
      orderNumber: s(r.order_number),
      productName: s(r.product_name),
      quantity: n(r.quantity),
      subtotal: n(r.subtotal),
      shippingPrice: n(r.shipping_price),
      totalPrice: n(r.total_price),
      createdAt: s(r.created_at),
      status: (r.status as OrderStatus) ?? "NEW",
    });
    groups.set(key, g);
  }
  return [...groups.values()];
}

/* ------------------------------ izmjene ------------------------------ */

/**
 * Promjena statusa + zapis u audit log. Vraća null ako narudžba ne
 * postoji ili je status isti (nema šta logovati).
 */
export async function setStatus(
  id: string,
  status: OrderStatus,
  actor = "admin"
): Promise<Order | null> {
  const cur = await getOrder(id);
  if (!cur) return null;
  if (cur.status === status) return cur;

  const ts = nowIso();
  // shipped_at / delivered_at se popune prvi put kad status uđe u taj
  // stadij — kasnije promjene ih ne brišu (treba nam stvarni datum)
  const shippedAt =
    status === "SHIPPED" && !cur.shippedAt ? ts : cur.shippedAt;
  const deliveredAt =
    status === "DELIVERED" && !cur.deliveredAt ? ts : cur.deliveredAt;

  await sql()`
    UPDATE orders SET
      status = ${status},
      shipped_at = ${shippedAt},
      delivered_at = ${deliveredAt},
      updated_at = ${ts}
     WHERE id = ${id}`;

  await addEvent(id, {
    kind: "status",
    field: "status",
    oldValue: cur.status,
    newValue: status,
    actor,
  });

  // FIFO zalihe prate isto "što se računa kao prodano" kao profitAsIfSold
  // (sve osim CANCELLED/RETURNED): ulazak u jedan od ta dva statusa
  // vraća povučenu robu u partiju, izlazak iz njih (reotvaranje) je
  // povlači ponovo. Best-effort, nikad ne baca dalje (vidi consume.ts).
  const CLOSED: OrderStatus[] = ["CANCELLED", "RETURNED"];
  const wasClosed = CLOSED.includes(cur.status);
  const isClosed = CLOSED.includes(status);
  if (!wasClosed && isClosed) {
    await reverseConsumption(id);
  } else if (wasClosed && !isClosed && cur.productId) {
    await consumeFifo(cur.productId, id, cur.quantity);
  }

  // Povezane stavke (korpa iz kolekcije, cross-sell dodatak, naknadno
  // dodan proizvod) su u ISTOJ pošiljci — prate status glavne narudžbe.
  // Samo one koje su bile u istom statusu kao glavna (ako je admin neku
  // stavku posebno promijenio, to se ne gazi). Svaka stavka ide kroz
  // ovu istu funkciju: svoj zapis u historiji i svoje FIFO zalihe.
  if (!cur.linkedOrderId) {
    for (const l of await listLinkedOrders([id])) {
      if (l.status === cur.status) await setStatus(l.id, status, actor);
    }
  }

  return getOrder(id);
}

export async function setStatusBulk(
  ids: string[],
  status: OrderStatus,
  actor = "admin"
): Promise<number> {
  let changed = 0;
  for (const id of ids) {
    const res = await setStatus(id, status, actor);
    if (res && res.status === status) changed++;
  }
  return changed;
}

/**
 * Briše narudžbu (npr. greškom upisana/duplirana) — SOFT delete, isti
 * obrazac kao products.deleted_at. Čim je deleted_at postavljen, narudžba
 * nestaje iz liste, dashboarda, Zarade, liste za pakovanje i A2B izvoza
 * (svi upiti već filtriraju "deleted_at IS NULL"), ali ostaje u bazi za
 * slučaj da je greškom obrisana — vraćanje je moguće direktno u bazi.
 * NE briše red iz Google Sheeta (to je eksterni sistem, nema ovdje
 * referencu na konkretan red) — to po potrebi treba ručno obrisati tamo.
 */
export async function deleteOrder(
  id: string,
  actor = "admin"
): Promise<Order | null> {
  const cur = await getOrder(id);
  if (!cur) return null;

  await sql()`
    UPDATE orders SET deleted_at = ${nowIso()}, updated_at = ${nowIso()}
     WHERE id = ${id}`;

  await addEvent(id, {
    kind: "deleted",
    actor,
  });

  // profitAsIfSold izbacuje deleted_at IS NOT NULL iz "prodano" — FIFO
  // zalihe moraju pratiti isto, inače obrisana narudžba ostaje "trajno
  // prodana" iz partije dok niko zapravo nije ni primijetio.
  await reverseConsumption(id);

  return cur;
}

export async function deleteOrderBulk(
  ids: string[],
  actor = "admin"
): Promise<number> {
  let changed = 0;
  for (const id of ids) {
    if (await deleteOrder(id, actor)) changed++;
  }
  return changed;
}

/** Obrisane narudžbe (zadnje prvo) — sigurnosna mreža za greškom obrisano. */
export async function listDeletedOrders(limit = 200): Promise<Order[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM orders WHERE deleted_at IS NOT NULL
     ORDER BY deleted_at DESC LIMIT ${limit}`;
  return rows.map(rowToOrder);
}

/** Vraća greškom obrisanu narudžbu — čisti deleted_at, upisuje u audit log. */
export async function restoreOrder(
  id: string,
  actor = "admin"
): Promise<Order | null> {
  const rows = await sql()<Row[]>`
    SELECT * FROM orders WHERE id = ${id} AND deleted_at IS NOT NULL LIMIT 1`;
  if (!rows[0]) return null;

  await sql()`
    UPDATE orders SET deleted_at = NULL, updated_at = ${nowIso()}
     WHERE id = ${id}`;

  await addEvent(id, { kind: "restored", actor });

  const restored = rows[0];
  const productId = restored.product_id ? String(restored.product_id) : null;
  const CLOSED: OrderStatus[] = ["CANCELLED", "RETURNED"];
  if (productId && !CLOSED.includes(String(restored.status) as OrderStatus)) {
    await consumeFifo(productId, id, n(restored.quantity));
  }

  return getOrder(id);
}

/**
 * Spaja više narudžbi ISTOG kupca u JEDNU — za slučaj kad je naručio
 * nekoliko puta posebno, a treba ići kao jedan paket. Shema ima "jedna
 * narudžba = jedan proizvod" (vidi schema.sql), pa prava narudžba sa
 * više stavki nije moguća — umjesto toga, NAJRANIJA od izabranih postaje
 * glavna (zadržava kupca/adresu/dostavu), njen "Proizvod" postaje spisak
 * svih stavki (npr. "1x Turpija, 2x Zvečke"), količina i vrijednost
 * proizvoda (subtotal) se saberu, a DOSTAVA SE NE SABIRA (jedan paket =
 * jedna dostava, uzima se dostava glavne narudžbe). Ostale narudžbe se
 * briše (deleteOrder) — nestaju iz liste/Zarade/pakovanja/A2B, uz trag u
 * audit logu da su spojene u glavnu, ne "otkazane" (da ne kvare stopu
 * otkazivanja u statistici).
 *
 * NAPOMENA: trošak (nabavna cijena) za spojeni red profit.ts računa po
 * imenu proizvoda — pošto "Proizvod" poslije spajanja više nije pravo
 * ime iz kataloga, taj jedan red će u Zaradi pokazati trošak 0 (ne
 * pogrešan, samo nepoznat) dok se ručno ne provjeri.
 */
export async function mergeOrders(
  ids: string[],
  actor = "admin"
): Promise<Order | null> {
  if (ids.length < 2) return null;
  const found = await Promise.all(ids.map((id) => getOrder(id)));
  const orders = found.filter((o): o is Order => o !== null);
  if (orders.length < 2) return null;

  orders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const [primary, ...rest] = orders;

  const r2 = (v: number) => Math.round(v * 100) / 100;
  const items = orders.map((o) => `${o.quantity}x ${o.productName}`).join(", ");
  const subtotal = r2(orders.reduce((s, o) => s + o.subtotal, 0));
  const quantity = orders.reduce((s, o) => s + o.quantity, 0);
  const cost = mergeCostSnapshots(orders);
  const totalPrice = r2(subtotal + primary.shippingPrice);
  const mergedNote = [primary.note, `Spojeno u jedan paket: ${items}`]
    .filter(Boolean)
    .join(" — ");

  const ts = nowIso();
  await sql()`
    UPDATE orders SET
      product_name = ${items},
      quantity = ${quantity},
      subtotal = ${subtotal},
      total_price = ${totalPrice},
      cost_price = ${cost.costPrice},
      cost_total = ${cost.costTotal},
      note = ${mergedNote},
      updated_at = ${ts}
     WHERE id = ${primary.id}`;

  await addEvent(primary.id, {
    kind: "merged",
    note: `Spojene narudžbe: ${rest.map((o) => o.orderNumber).join(", ")}`,
    actor,
  });

  for (const o of rest) {
    // VAŽNO: preusmjeri ledger potrošnje PRIJE deleteOrder-a. Spajanje
    // može kombinovati RAZLIČITE proizvode (vidi komentar iznad), pa se
    // ništa od stvarno prodate robe ne smije "vratiti na stanje" samo
    // zato što je narudžba promijenila broj — deleteOrder ispod i dalje
    // zove reverseConsumption(o.id), ali tad ledger za o.id već ne
    // postoji (preknjižen je pod primary.id), pa je to no-op.
    await reassignConsumption(o.id, primary.id);
    await deleteOrder(o.id, actor);
    await addEvent(o.id, {
      kind: "merged_into",
      note: `Spojeno u ${primary.orderNumber}`,
      actor,
    });
  }

  return getOrder(primary.id);
}

/** Kurir / tracking broj — svaka izmjena ide u audit log. */
export async function setShipping(
  id: string,
  patch: { courier?: string; trackingNumber?: string },
  actor = "admin"
): Promise<Order | null> {
  const cur = await getOrder(id);
  if (!cur) return null;

  const courier = patch.courier !== undefined ? patch.courier : cur.courier;
  const tracking =
    patch.trackingNumber !== undefined ? patch.trackingNumber : cur.trackingNumber;

  await sql()`
    UPDATE orders SET courier = ${courier}, tracking_number = ${tracking},
      updated_at = ${nowIso()}
     WHERE id = ${id}`;

  if (courier !== cur.courier) {
    await addEvent(id, {
      kind: "field",
      field: "courier",
      oldValue: cur.courier,
      newValue: courier,
      actor,
    });
  }
  if (tracking !== cur.trackingNumber) {
    await addEvent(id, {
      kind: "field",
      field: "tracking_number",
      oldValue: cur.trackingNumber,
      newValue: tracking,
      actor,
    });
  }

  return getOrder(id);
}

/**
 * Podaci o kupcu (ime, telefon, adresa, grad) — za ispravku greške u
 * kucanju (npr. pogrešan broj telefona otkriven pri spajanju narudžbi).
 * Telefon se ponovo normalizuje (phone_normalized) da pretraga i
 * dedup i dalje rade sa ispravljenim brojem. Svaka promjena ide u audit
 * log, isti obrazac kao setShipping.
 */
export async function setCustomerInfo(
  id: string,
  patch: {
    customerName?: string;
    phone?: string;
    address?: string;
    city?: string;
  },
  actor = "admin"
): Promise<Order | null> {
  const cur = await getOrder(id);
  if (!cur) return null;

  const customerName = patch.customerName ?? cur.customerName;
  const phone = patch.phone ?? cur.phone;
  const address = patch.address ?? cur.address;
  const city = patch.city ?? cur.city;
  const phoneNormalized = normalizePhone(phone);

  await sql()`
    UPDATE orders SET
      customer_name = ${customerName},
      phone = ${phone},
      phone_normalized = ${phoneNormalized},
      address = ${address},
      city = ${city},
      updated_at = ${nowIso()}
     WHERE id = ${id}`;

  const changes: [string, string, string][] = [
    ["customer_name", cur.customerName, customerName],
    ["phone", cur.phone, phone],
    ["address", cur.address, address],
    ["city", cur.city, city],
  ];
  for (const [field, oldValue, newValue] of changes) {
    if (oldValue !== newValue) {
      await addEvent(id, { kind: "field", field, oldValue, newValue, actor });
    }
  }

  return getOrder(id);
}

/* ------------------------------ Sheets sync ------------------------------ */

export async function markSheetSynced(id: string) {
  const ts = nowIso();
  await sql()`
    UPDATE orders SET sheet_synced = true, sheet_synced_at = ${ts},
      sheet_error = '', sheet_attempts = sheet_attempts + 1,
      updated_at = ${ts}
     WHERE id = ${id}`;
  await addEvent(id, { kind: "sheet", newValue: "synced", actor: "sistem" });
}

export async function markSheetFailed(id: string, error: string) {
  await sql()`
    UPDATE orders SET sheet_synced = false, sheet_error = ${error.slice(0, 1000)},
      sheet_attempts = sheet_attempts + 1, updated_at = ${nowIso()}
     WHERE id = ${id}`;
  await addEvent(id, {
    kind: "sheet",
    newValue: "failed",
    note: error.slice(0, 500),
    actor: "sistem",
  });
}

export async function countUnsynced(): Promise<number> {
  const rows = await sql()<Row[]>`
    SELECT COUNT(*) AS c FROM orders
     WHERE deleted_at IS NULL AND sheet_synced = false`;
  return n(rows[0]?.c);
}

export async function listUnsynced(limit = 100): Promise<Order[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM orders
     WHERE deleted_at IS NULL AND sheet_synced = false
     ORDER BY created_at ASC LIMIT ${limit}`;
  return rows.map(rowToOrder);
}

/**
 * Narudžbe koje čekaju pakovanje — sve što još nije poslano (NOVA,
 * POTVRĐENA, PAKOVANJE), od najstarije ka najnovijoj. Koristi je stranica
 * za pakovanje (bez logina, za mamu) — namjerno samo minimum podataka.
 */
export interface PackingItem {
  orderNumber: string;
  customerName: string;
  productName: string;
  quantity: number;
  createdAt: string;
}

/**
 * `fromDate` (YYYY-MM-DD, Sarajevo kalendarski dan) je opciono — bira ga
 * onaj ko otvori link (obično admin, za sebe ili prije nego pošalje link
 * mami), da stara/već obrađena zaostala pošiljka ne zatrpava listu.
 * Izvor narudžbe (web, Messenger/"Narudžba van sajta"…) se NE filtrira —
 * sve što ima status za pakovanje ide na listu, bez obzira odakle stiglo.
 */
export async function listPackingQueue(fromDate?: string): Promise<PackingItem[]> {
  const db = sql();
  let where = db`deleted_at IS NULL AND status IN ('NEW', 'CONFIRMED', 'PACKING')`;
  if (fromDate) {
    where = db`${where} AND (created_at::timestamptz) AT TIME ZONE 'Europe/Sarajevo' >= ${fromDate}::date`;
  }
  const rows = await db<
    { order_number: string; customer_name: string; product_name: string; quantity: number; created_at: string }[]
  >`
    SELECT order_number, customer_name, product_name, quantity, created_at
      FROM orders
     WHERE ${where}
     ORDER BY created_at ASC`;
  return rows.map((r) => ({
    orderNumber: r.order_number,
    customerName: r.customer_name,
    productName: r.product_name,
    quantity: r.quantity,
    createdAt: r.created_at,
  }));
}

/* ------------------------------ anti-spam ------------------------------ */

/**
 * Koliko je narudžbi stiglo sa istog telefona / IP-a u zadnjih N minuta.
 * Rate limiting ide preko baze, ne preko memorije procesa — na Vercelu
 * svaki request može pasti na drugu instancu, pa in-memory brojač ne bi
 * ništa zaštitio.
 */
export async function recentOrderCount(
  phoneNormalized: string,
  clientIp: string,
  minutes = 10
): Promise<{ byPhone: number; byIp: number }> {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const db = sql();
  // sekvencijalno, iz istog razloga kao listFilterOptions
  const p = phoneNormalized
    ? await db<Row[]>`SELECT COUNT(*) AS c FROM orders
                       WHERE phone_normalized = ${phoneNormalized}
                         AND created_at >= ${since}
                         AND linked_order_id = ''`
    : ([{ c: 0 }] as Row[]);
  const i = clientIp
    ? await db<Row[]>`SELECT COUNT(*) AS c FROM orders
                       WHERE client_ip = ${clientIp} AND created_at >= ${since}
                         AND linked_order_id = ''`
    : ([{ c: 0 }] as Row[]);
  return { byPhone: n(p[0]?.c), byIp: n(i[0]?.c) };
}

/* --------------------------- ručni brojač prodaje --------------------------- */

export interface ManualSale {
  id: string;
  date: string;
  productName: string;
  quantity: number;
  note: string;
  createdAt: string;
}

function rowToManualSale(r: Row): ManualSale {
  return {
    id: s(r.id),
    date: s(r.date),
    productName: s(r.product_name),
    quantity: Math.round(n(r.quantity)),
    note: s(r.note),
    createdAt: s(r.created_at),
  };
}

export async function insertManualSale(input: {
  date: string;
  productName: string;
  quantity: number;
  note?: string;
}): Promise<ManualSale> {
  const rows = await sql()<Row[]>`
    INSERT INTO manual_sales (id, date, product_name, quantity, note, created_at)
    VALUES (${newId("msl")}, ${input.date}, ${input.productName}, ${input.quantity},
            ${input.note ?? ""}, ${nowIso()})
    RETURNING *`;
  return rowToManualSale(rows[0]);
}

export async function deleteManualSale(id: string): Promise<void> {
  await sql()`DELETE FROM manual_sales WHERE id = ${id}`;
}

export async function listManualSales(limit = 200): Promise<ManualSale[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM manual_sales ORDER BY date DESC, created_at DESC LIMIT ${limit}`;
  return rows.map(rowToManualSale);
}
