export const ORDER_STATUSES = [
  "NEW",
  "CONFIRMED",
  "PACKING",
  "SHIPPED",
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Nazivi statusa u adminu — baza čuva engleski kod, korisnik vidi ovo. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  NEW: "Nova",
  CONFIRMED: "Potvrđena",
  PACKING: "Pakovanje",
  SHIPPED: "Poslana",
  DELIVERED: "Dostavljena",
  RETURNED: "Vraćena",
  CANCELLED: "Otkazana",
};

/** Boja badge-a po statusu (klase su u admin.css). */
export const STATUS_CLASS: Record<OrderStatus, string> = {
  NEW: "adm-st-new",
  CONFIRMED: "adm-st-confirmed",
  PACKING: "adm-st-packing",
  SHIPPED: "adm-st-shipped",
  DELIVERED: "adm-st-delivered",
  RETURNED: "adm-st-returned",
  CANCELLED: "adm-st-cancelled",
};

/** Ikonica po statusu — za brzo skeniranje tabele pogledom, bez čitanja teksta. */
export const STATUS_ICON: Record<OrderStatus, string> = {
  NEW: "🆕",
  CONFIRMED: "✅",
  PACKING: "📦",
  SHIPPED: "🚚",
  DELIVERED: "🏁",
  RETURNED: "↩️",
  CANCELLED: "❌",
};

/**
 * Iste boje kao .adm-st-* klase u admin.css, ali kao hex — za mjesta gdje
 * treba inline stil (npr. pozadina <select> elementa, koji ne može nositi
 * proizvoljnu klasu po opciji). Namjerno dupliranje s CSS-om: ako mijenjaš
 * jedno, promijeni i drugo.
 */
export const STATUS_COLOR: Record<OrderStatus, { bg: string; fg: string }> = {
  NEW: { bg: "#e4ecfb", fg: "#1d4ed8" },
  CONFIRMED: { bg: "#e0f2f6", fg: "#0e7490" },
  PACKING: { bg: "#fdf1dc", fg: "#b7791f" },
  SHIPPED: { bg: "#ede4fb", fg: "#6d28d9" },
  DELIVERED: { bg: "#e4f6eb", fg: "#148a4b" },
  RETURNED: { bg: "#fdeee0", fg: "#c2410c" },
  CANCELLED: { bg: "#f6e4e4", fg: "#b3261e" },
};

export function isOrderStatus(v: unknown): v is OrderStatus {
  return typeof v === "string" && (ORDER_STATUSES as readonly string[]).includes(v);
}

/**
 * Razlozi za "Ne isporučeno" log — bilješke dok se rješava problem oko
 * isporuke (kurir zvao, broj pogrešan i sl.), NEZAVISNO od statusa
 * narudžbe (vidi addDeliveryIssue u repo.ts). Status se i dalje mijenja
 * ručno tek kad se zna kraj priče.
 */
export const DELIVERY_ISSUE_REASONS = [
  "Pogrešan broj",
  "Ne javlja se",
  "Odbio preuzeti",
  "Nije bio kod kuće",
  "Ostalo",
] as const;

export type DeliveryIssueReason = (typeof DELIVERY_ISSUE_REASONS)[number];

/** Statusi kod kojih se narudžba smatra "riješenom" — nestaje sa liste "Ne isporučeno". */
export const DELIVERY_RESOLVED_STATUSES: OrderStatus[] = [
  "DELIVERED",
  "RETURNED",
  "CANCELLED",
];

export interface Order {
  id: string;
  orderNumber: string;
  createdAt: string;
  updatedAt: string;

  customerName: string;
  phone: string;
  phoneNormalized: string;
  email: string;
  city: string;
  address: string;
  postalCode: string;
  note: string;

  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  /** Naziv izabranog paketa ("2 seta (6 zvečki)") — "" ako narudžba nije iz paketne ponude. */
  bundleLabel: string;

  subtotal: number;
  shippingPrice: number;
  discount: number;
  totalPrice: number;

  /** Fotografija products.nabavna_cijena u trenutku prodaje. 0 = nepoznato
   *  (proizvod bez productId-a ili bez unesene nabavne cijene), ne "besplatno". */
  costPrice: number;
  costTotal: number;

  paymentMethod: string;
  status: OrderStatus;

  courier: string;
  trackingNumber: string;
  shippingStatus: string;
  shippedAt: string | null;
  deliveredAt: string | null;

  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  utmTerm: string;
  fbclid: string;
  landingPage: string;
  referrer: string;

  sheetSynced: boolean;
  sheetSyncedAt: string | null;
  sheetError: string;
  sheetAttempts: number;

  source: string;

  /** id GLAVNE narudžbe ako je ovo cross-sell dodatak uz nju — "" = standardna narudžba. */
  linkedOrderId: string;

  /** Slug prodajne kolekcije preko koje je stavka naručena — "" = obična narudžba (vidi kolekcije.sql). */
  kolekcija?: string;

  /** id ORIGINALNE narudžbe ako je ovo zamjena za pogrešno poslan artikal — "" = standardna narudžba. */
  replacesOrderId: string;
  /** Kad je admin označio da je kurir pokupio pogrešan artikal nazad (samo evidencija, ne poziva kurira). */
  wrongItemPickedUpAt: string | null;
}

/**
 * Jedan kupac = jedan `phone_normalized` (vidi phone.ts) — isti broj
 * upisan na desetak načina broji se kao ista osoba. Ime/grad/telefon su
 * iz NAJNOVIJE narudžbe te osobe (mogu se malo razlikovati od narudžbe
 * do narudžbe, uzimamo zadnji upisan).
 */
export interface Customer {
  phoneNormalized: string;
  customerName: string;
  phone: string;
  city: string;
  ordersCount: number;
  deliveredCount: number;
  /** Zbir total_price SAMO dostavljenih narudžbi — stvarno naplaćeno (pouzeće). */
  totalSpent: number;
  lastOrderAt: string;
}

/**
 * Grupa narudžbi za koje sumnjamo da su greškom duplirane — isti kupac
 * (phone_normalized), isti proizvod, naručeno 2+ puta unutar par dana.
 * Vjerovatno isti razlog kao i rate limit na checkoutu (dupli klik,
 * kupac mislio da prvi put nije prošlo i probao opet) — ovdje se admin
 * samo upozori da provjeri/kontaktira kupca, ništa se ne mijenja samo.
 */
export interface DuplicateOrderGroup {
  phoneNormalized: string;
  phone: string;
  productName: string;
  orders: {
    id: string;
    orderNumber: string;
    customerName: string;
    createdAt: string;
    status: OrderStatus;
  }[];
}

/** Isti broj telefona, više narudžbi ISTI dan — kandidat za jedan paket. */
export interface SameDayOrderGroup {
  phoneNormalized: string;
  phone: string;
  customerName: string;
  /** YYYY-MM-DD, kalendarski dan (Europe/Sarajevo). */
  day: string;
  orders: {
    id: string;
    orderNumber: string;
    productName: string;
    quantity: number;
    subtotal: number;
    shippingPrice: number;
    totalPrice: number;
    createdAt: string;
    status: OrderStatus;
  }[];
}

export interface OrderEvent {
  id: string;
  orderId: string;
  createdAt: string;
  kind: string;
  field: string;
  oldValue: string;
  newValue: string;
  actor: string;
  note: string;
}

/** Marketing kontekst koji stigne sa checkouta (hvata ga UtmCapture). */
export interface OrderAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  landingPage?: string;
  referrer?: string;
}

/** Ulaz u createOrder() — ovo checkout forma pošalje na /api/orders. */
export interface CreateOrderInput {
  idempotencyKey: string;
  customerName: string;
  phone: string;
  address: string;
  city: string;
  email?: string;
  postalCode?: string;
  note?: string;

  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  shippingPrice: number;
  /**
   * Izabrani paket (vidi ProductBundle u cms/types.ts) — kad je poslan,
   * server NIKAD ne vjeruje quantity/unitPrice iz zahtjeva: učita pravi
   * proizvod iz baze, nađe ovaj paket po id-u i sam izračuna cijenu i
   * količinu iz njega (vidi createOrder u service.ts). Tako kupac ne
   * može cijenu paketa promijeniti kroz browser.
   */
  bundleId?: string;

  /**
   * Cross-sell checkbox (vidi ProductUpsell u cms/types.ts) — kad je true,
   * server NIKAD ne vjeruje browseru koji je proizvod/cijena: ponovo pročita
   * ponudu iz baze (getPublishedUpsell) i napravi DRUGU, povezanu narudžbu
   * (vidi createOrder u service.ts). Ignoriše se ako productId nedostaje.
   */
  upsellChecked?: boolean;

  /** Dodatna polja koja postojeći Apps Script očekuje — prolaze kroz. */
  sheetExtras?: Record<string, unknown>;

  attribution?: OrderAttribution;
}
