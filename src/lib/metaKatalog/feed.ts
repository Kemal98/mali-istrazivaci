import { CATEGORY_LABELS, type CategoryKey } from "@/lib/home/types";

/**
 * Meta Product Catalog — čista logika (bez baze), da se može testirati.
 *
 * ID u feedu = trajni ID proizvoda iz baze (products.id, npr.
 * "prod_d992bec49a734332"). ISTI ID šalje Meta Pixel u content_ids
 * (CmsPixel, CmsCheckout, korpa, /hvala) i Conversions API — po tome Meta
 * povezuje ko je šta gledao/kupio s proizvodom iz kataloga.
 */

export const SITE_URL = "https://www.maliistrazivaci.ba";
export const BRAND = "Mali Istraživači";

/** Postavke kataloga po proizvodu (admin → proizvod → tab META KATALOG). */
export interface MetaPostavke {
  ukljucen: boolean;
  naziv: string;
  opis: string;
  slika: string;
  /** Google product category — ID ili puna putanja; prazno = zadano po kategoriji shopa. */
  metaKategorija: string;
  bestseller: boolean;
  novo: boolean;
  velikeZalihe: boolean;
  visokaMarza: boolean;
}

export const PRAZNE_POSTAVKE: MetaPostavke = {
  ukljucen: false,
  naziv: "",
  opis: "",
  slika: "",
  metaKategorija: "",
  bestseller: false,
  novo: false,
  velikeZalihe: false,
  visokaMarza: false,
};

/**
 * Custom labels — NEUTRALNE šifre (feed je javan, pa poslovni podaci kao
 * "visoka marža" ne smiju biti čitljivi). Značenje zna samo admin
 * (legenda na stranici Meta katalog). Product Set u Meta-i se pravi po
 * pravilu npr. "custom_label_4 = m1".
 */
export const LABELE = {
  custom_label_0: { opis: "Kategorija shopa", vrijednosti: "bebe, djevojcice, djecaci, edukativno, kreativno, ostalo" },
  custom_label_1: { opis: "Bestseller", vrijednosti: "p1 = da, p0 = ne" },
  custom_label_2: { opis: "Novi proizvod", vrijednosti: "n1 = da, n0 = ne" },
  custom_label_3: { opis: "Velike zalihe", vrijednosti: "z1 = da, z0 = ne" },
  custom_label_4: { opis: "Visoka marža", vrijednosti: "m1 = da, m0 = ne" },
} as const;

/** Zadana Google kategorija po kategoriji shopa (admin je može pregaziti po proizvodu). */
const ZADANA_GOOGLE_KATEGORIJA: Record<string, string> = {
  bebe: "Baby & Toddler > Baby Toys & Activity Equipment",
  edukativno: "Toys & Games > Toys > Educational Toys",
};
const OPSTA_GOOGLE_KATEGORIJA = "Toys & Games > Toys";

/** Ulaz u feed: objavljeni podaci proizvoda (bez nabavne cijene i sl.). */
export interface FeedProizvod {
  id: string;
  slug: string;
  naziv: string;
  cijena: number | null;
  staraCijena: number | null;
  shopKategorija: string;
  rasprodano: boolean;
  /** Sistem zaliha kaže da nema robe (ima partije, raspoloživo ≤ 0). */
  nemaZaliha: boolean;
  slika: string;
  galerija: string[];
  /** Kandidati za opis, redom: SEO opis, prvi tekst sa stranice, podnaslov. */
  opisi: string[];
  postavke: MetaPostavke;
}

export interface FeedStavka {
  id: string;
  title: string;
  description: string;
  availability: "in stock" | "out of stock";
  condition: "new";
  price: string;
  sale_price: string;
  link: string;
  image_link: string;
  additional_image_link: string[];
  brand: string;
  product_type: string;
  google_product_category: string;
  custom_label_0: string;
  custom_label_1: string;
  custom_label_2: string;
  custom_label_3: string;
  custom_label_4: string;
}

export const cijenaBAM = (n: number) => `${n.toFixed(2)} BAM`;

/** Ukloni oznake formatiranja (RichText: **bold**, __italic__, ++veće++, --manje--) i suvišne razmake. */
export function cistTekst(s: string): string {
  return s
    .replace(/\*\*|__|\+\+|--/g, "")
    .replace(/^\s*-\s+/gm, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Apsolutni HTTPS link (relativne putanje sa sajta dobiju domen; http → https). */
export function apsolutniUrl(u: string): string {
  const t = (u || "").trim();
  if (!t) return "";
  if (t.startsWith("//")) return `https:${t}`;
  if (t.startsWith("http://")) return `https://${t.slice(7)}`;
  if (t.startsWith("https://")) return t;
  if (t.startsWith("/")) return `${SITE_URL}${t}`;
  return "";
}

export function uFeedStavku(p: FeedProizvod): FeedStavka {
  const m = p.postavke;
  const cijena = p.cijena ?? 0;
  const akcija = p.staraCijena !== null && p.staraCijena > cijena;
  // prvi kandidat koji je stvarno opis (bar 40 znakova), inače prvi neprazan
  const kandidati = p.opisi.map(cistTekst).filter(Boolean);
  const opis =
    cistTekst(m.opis) ||
    kandidati.find((t) => t.length >= 40) ||
    kandidati[0] ||
    cistTekst(m.naziv || p.naziv);
  const kat = p.shopKategorija;
  const glavna = apsolutniUrl(m.slika) || apsolutniUrl(p.slika);
  const dodatne = p.galerija
    .map(apsolutniUrl)
    .filter((u) => u && u !== glavna)
    .filter((u, i, a) => a.indexOf(u) === i)
    .slice(0, 10);
  return {
    id: p.id,
    title: cistTekst(m.naziv || p.naziv).slice(0, 200),
    description: opis.slice(0, 5000),
    availability: p.rasprodano || p.nemaZaliha ? "out of stock" : "in stock",
    condition: "new",
    // Akcija: "price" je redovna (stara) cijena, "sale_price" ono što kupac plaća.
    price: cijenaBAM(akcija ? (p.staraCijena as number) : cijena),
    sale_price: akcija ? cijenaBAM(cijena) : "",
    link: `${SITE_URL}/${p.slug}`,
    image_link: glavna,
    additional_image_link: dodatne,
    brand: BRAND,
    product_type: kat
      ? `Igračke > ${CATEGORY_LABELS[kat as CategoryKey] ?? kat}`
      : "Igračke",
    google_product_category:
      m.metaKategorija.trim() || ZADANA_GOOGLE_KATEGORIJA[kat] || OPSTA_GOOGLE_KATEGORIJA,
    custom_label_0: kat || "ostalo",
    custom_label_1: m.bestseller ? "p1" : "p0",
    custom_label_2: m.novo ? "n1" : "n0",
    custom_label_3: m.velikeZalihe ? "z1" : "z0",
    custom_label_4: m.visokaMarza ? "m1" : "m0",
  };
}

/** Lokalna provjera — šta Meta vjerovatno odbije ili prikaže loše. */
export function provjeriStavku(p: FeedProizvod, s: FeedStavka): string[] {
  const g: string[] = [];
  if (p.cijena === null || !(p.cijena > 0)) g.push("Nema cijene");
  if (!s.image_link) g.push("Nema glavne fotografije (ili link nije javni HTTPS)");
  if (!s.title) g.push("Nema naziva");
  else if (s.title.length > 150) g.push("Naziv duži od 150 znakova (Meta ga skraćuje)");
  if (!cistTekst(p.postavke.opis) && !p.opisi.map(cistTekst).find(Boolean))
    g.push("Nema opisa (koristi se naziv) — upiši kratki opis");
  if (!p.shopKategorija) g.push("Nema kategorije shopa (custom_label_0 = ostalo)");
  if (p.nemaZaliha && !p.rasprodano)
    g.push("U Zalihama i nabavkama je 0 komada → u feedu je out of stock (dodaj partiju ako ima robe)");
  else if (s.description.length < 40) g.push("Opis je vrlo kratak — upiši kratki opis za katalog");
  return g;
}

export function xmlEsc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** RSS 2.0 + Google namespace (format koji Meta Commerce Manager prima za scheduled feed). */
export function renderFeedXml(stavke: FeedStavka[], izgradjeno = new Date()): string {
  const el = (tag: string, v: string) => (v ? `      <g:${tag}>${xmlEsc(v)}</g:${tag}>\n` : "");
  const items = stavke
    .map(
      (s) =>
        "    <item>\n" +
        el("id", s.id) +
        el("title", s.title) +
        el("description", s.description) +
        el("availability", s.availability) +
        el("condition", s.condition) +
        el("price", s.price) +
        el("sale_price", s.sale_price) +
        el("link", s.link) +
        el("image_link", s.image_link) +
        s.additional_image_link.map((u) => el("additional_image_link", u)).join("") +
        el("brand", s.brand) +
        el("product_type", s.product_type) +
        el("google_product_category", s.google_product_category) +
        el("custom_label_0", s.custom_label_0) +
        el("custom_label_1", s.custom_label_1) +
        el("custom_label_2", s.custom_label_2) +
        el("custom_label_3", s.custom_label_3) +
        el("custom_label_4", s.custom_label_4) +
        "    </item>\n"
    )
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n' +
    "  <channel>\n" +
    `    <title>${xmlEsc(BRAND)}</title>\n` +
    `    <link>${SITE_URL}</link>\n` +
    `    <description>${xmlEsc(`${BRAND} — katalog proizvoda (${izgradjeno.toISOString()})`)}</description>\n` +
    items +
    "  </channel>\n" +
    "</rss>\n"
  );
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
}

export function sanitizePostavke(raw: unknown): MetaPostavke {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    ukljucen: o.ukljucen === true,
    naziv: str(o.naziv, 200),
    opis: str(o.opis, 2000),
    slika: str(o.slika, 600),
    metaKategorija: str(o.metaKategorija, 200),
    bestseller: o.bestseller === true,
    novo: o.novo === true,
    velikeZalihe: o.velikeZalihe === true,
    visokaMarza: o.visokaMarza === true,
  };
}

export function sanitizeSvePostavke(raw: unknown): Record<string, MetaPostavke> {
  const out: Record<string, MetaPostavke> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[A-Za-z0-9_-]{1,64}$/.test(k)) out[k] = sanitizePostavke(v);
  }
  return out;
}
