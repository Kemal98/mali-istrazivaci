import { slugify } from "@/lib/cms/slug";

/**
 * PRODAJNE KOLEKCIJE (/kolekcije/<slug>) — stranice s više odabranih
 * proizvoda i zajedničkom korpom, za carousel reklame (MODEL 2).
 * Pojedinačne prodajne stranice proizvoda (MODEL 1, "PORUČI SADA") se
 * ovim ne mijenjaju — obje koriste iste proizvode, cijene, zalihe i
 * isti sistem narudžbi.
 *
 * Kolekcije se čuvaju kao JSON u `settings` (ključ "kolekcije") — malo
 * zapisa, bez potrebe za novom tabelom. Proizvodi se u kolekciji čuvaju
 * SAMO kao referenca (productId + redoslijed + oznake); naziv, slike,
 * cijena i stanje se uvijek čitaju iz proizvoda, pa izmjena proizvoda
 * odmah važi u svim kolekcijama.
 *
 * (Zamjenjuje raniju "akcije" verziju — /akcija/... preusmjerava ovamo.)
 */

export type KolekcijaStatus = "draft" | "published" | "archived";
export type Oznaka = "" | "bestseller" | "novo";

export interface KolekcijaStavka {
  productId: string;
  istaknut: boolean;
  oznaka: Oznaka;
  /** Opciona niža cijena SAMO u ovoj kolekciji; null = cijena proizvoda. */
  akcijskaCijena: number | null;
}

export interface KolekcijaFaq {
  pitanje: string;
  odgovor: string;
}

export interface Kolekcija {
  id: string;
  slug: string;
  interniNaziv: string;
  naslov: string;
  opis: string;
  banner: string;
  bannerMobile: string;
  promoPoruka: string;
  /** "YYYY-MM-DD" (Sarajevo) ili "" — od kad kolekcija prima narudžbe. */
  pocetak: string;
  /** "YYYY-MM-DD" (Sarajevo) ili "" — zadnji dan akcije (uključivo). */
  kraj: string;
  seoNaslov: string;
  seoOpis: string;
  ogSlika: string;
  status: KolekcijaStatus;
  proizvodi: KolekcijaStavka[];
  faq: KolekcijaFaq[];
  kreirano: string;
  azurirano: string;
}

/** Postavke korpe — admin → Kolekcije → Postavke korpe. Besplatna dostava je ISKLJUČENA dok je admin ne uključi. */
export interface KorpaPostavke {
  besplatnaDostava: boolean;
  pragBesplatne: number;
  prikaziIndikator: boolean;
  prikaziPreporuke: boolean;
}

export const DOSTAVA = 10;

export const ZADANE_POSTAVKE: KorpaPostavke = {
  besplatnaDostava: false,
  pragBesplatne: 0,
  prikaziIndikator: true,
  prikaziPreporuke: true,
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Dostava za iznos proizvoda u korpi — jednom po narudžbi; besplatna samo ako je admin uključio. */
export function dostavaZa(proizvodi: number, p: KorpaPostavke): number {
  if (p.besplatnaDostava && p.pragBesplatne > 0 && proizvodi >= p.pragBesplatne) return 0;
  return DOSTAVA;
}

/** Koliko još fali do besplatne dostave (null = besplatna dostava nije uključena). */
export function doBesplatne(proizvodi: number, p: KorpaPostavke): number | null {
  if (!p.besplatnaDostava || !(p.pragBesplatne > 0)) return null;
  return Math.max(0, r2(p.pragBesplatne - proizvodi));
}

/** Današnji datum u Sarajevu, "YYYY-MM-DD". */
export function danasSarajevo(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sarajevo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export type Faza = "nacrt" | "arhivirana" | "uskoro" | "zavrsena" | "aktivna";

/** Opis faze za crnu traku admin pregleda. */
export const FAZA_OPIS: Record<Faza, string> = {
  aktivna: "objavljena i aktivna",
  nacrt: "nacrt, još nije javna",
  uskoro: "objavljena, počinje kasnije",
  zavrsena: "završena",
  arhivirana: "arhivirana",
};

/** U kojoj je fazi kolekcija danas — samo "aktivna" prima narudžbe. */
export function faza(k: Pick<Kolekcija, "status" | "pocetak" | "kraj">, danas = danasSarajevo()): Faza {
  if (k.status === "archived") return "arhivirana";
  if (k.status !== "published") return "nacrt";
  if (k.pocetak && danas < k.pocetak) return "uskoro";
  if (k.kraj && danas > k.kraj) return "zavrsena";
  return "aktivna";
}

/** Cijena u kolekciji i "redovna" (precrtana) cijena — samo stvarni popusti. */
export function cijeneUKolekciji(
  stavka: Pick<KolekcijaStavka, "akcijskaCijena">,
  cijena: number,
  staraCijena: number | null
): { cijena: number; redovna: number | null; popust: number } {
  const a = stavka.akcijskaCijena;
  const prodajna = typeof a === "number" && a > 0 && a < cijena ? a : cijena;
  const stara = Math.max(staraCijena ?? 0, cijena);
  const redovna = stara > prodajna ? stara : null;
  const popust = redovna ? Math.round((1 - prodajna / redovna) * 100) : 0;
  return { cijena: prodajna, redovna, popust };
}

/* ------------------------------ sanitize ------------------------------ */

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max) : "";
}
const datum = (v: unknown) => {
  const s = str(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
};

export function sanitizeKolekcija(raw: unknown, now = new Date().toISOString()): Kolekcija {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const naslov = str(o.naslov, 140);
  const interni = str(o.interniNaziv, 140) || naslov || "Nova kolekcija";
  const status = (["draft", "published", "archived"] as const).includes(o.status as KolekcijaStatus)
    ? (o.status as KolekcijaStatus)
    : "draft";
  const vidjeni = new Set<string>();
  const proizvodi: KolekcijaStavka[] = [];
  for (const x of Array.isArray(o.proizvodi) ? o.proizvodi.slice(0, 200) : []) {
    const p = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const productId = str(p.productId, 64);
    if (!productId || vidjeni.has(productId)) continue;
    vidjeni.add(productId);
    const ac = Math.round(Number(p.akcijskaCijena) * 100) / 100;
    proizvodi.push({
      productId,
      istaknut: p.istaknut === true,
      oznaka: p.oznaka === "bestseller" || p.oznaka === "novo" ? p.oznaka : "",
      akcijskaCijena: p.akcijskaCijena !== null && p.akcijskaCijena !== "" && Number.isFinite(ac) && ac > 0 ? ac : null,
    });
  }
  const faq: KolekcijaFaq[] = (Array.isArray(o.faq) ? o.faq.slice(0, 20) : [])
    .map((f) => {
      const x = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
      return { pitanje: str(x.pitanje, 200), odgovor: str(x.odgovor, 1500) };
    })
    .filter((f) => f.pitanje);
  return {
    id: str(o.id, 40) || `kol_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    slug: slugify(str(o.slug, 80) || naslov || interni) || "kolekcija",
    interniNaziv: interni,
    naslov: naslov || interni,
    opis: str(o.opis, 600),
    banner: str(o.banner, 600),
    bannerMobile: str(o.bannerMobile, 600),
    promoPoruka: str(o.promoPoruka, 200),
    pocetak: datum(o.pocetak),
    kraj: datum(o.kraj),
    seoNaslov: str(o.seoNaslov, 140),
    seoOpis: str(o.seoOpis, 300),
    ogSlika: str(o.ogSlika, 600),
    status,
    proizvodi,
    faq,
    kreirano: str(o.kreirano, 40) || now,
    azurirano: str(o.azurirano, 40) || now,
  };
}

export function sanitizeKolekcije(raw: unknown): Kolekcija[] {
  if (!Array.isArray(raw)) return [];
  const out: Kolekcija[] = [];
  const slugs = new Set<string>();
  for (const r of raw.slice(0, 200)) {
    const k = sanitizeKolekcija(r);
    let slug = k.slug;
    let i = 2;
    while (slugs.has(slug)) slug = `${k.slug}-${i++}`;
    slugs.add(slug);
    out.push({ ...k, slug });
  }
  return out;
}

export function sanitizePostavke(raw: unknown): KorpaPostavke {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const prag = Math.round(Number(o.pragBesplatne) * 100) / 100;
  return {
    besplatnaDostava: o.besplatnaDostava === true,
    pragBesplatne: Number.isFinite(prag) && prag > 0 && prag < 100000 ? prag : 0,
    prikaziIndikator: o.prikaziIndikator !== false,
    prikaziPreporuke: o.prikaziPreporuke !== false,
  };
}

/* ------------------------- javni prikaz proizvoda ------------------------- */

/** Proizvod kako ga vidi javna stranica kolekcije (kartica + brzi pregled + korpa). Bez nabavnih cijena. */
export interface KolekcijaProizvod {
  id: string;
  slug: string;
  naziv: string;
  slika: string;
  slika2: string;
  korist: string;
  cijena: number;
  redovna: number | null;
  popust: number;
  rasprodano: boolean;
  varijante: string[];
  trazitiGodine: boolean;
  ocjena: number;
  brojRecenzija: number;
  istaknut: boolean;
  oznaka: Oznaka;
  // brzi pregled
  galerija: string[];
  medij: { tip: "gif" | "video"; url: string } | null;
  benefiti: string[];
  opis: string;
  uKutiji: string[];
}

/** Link za carousel karticu: kolekcija s tim proizvodom prvim. */
export function carouselLink(site: string, kolekcijaSlug: string, productSlug: string): string {
  return `${site}/kolekcije/${kolekcijaSlug}?proizvod=${encodeURIComponent(productSlug)}`;
}

/** Proizvod iz ?proizvod= ide prvi; nepoznat slug = standardni redoslijed. */
export function redoslijedZaCarousel<T extends { slug: string }>(lista: T[], prviSlug: string | undefined): T[] {
  if (!prviSlug) return lista;
  const i = lista.findIndex((p) => p.slug === prviSlug);
  if (i <= 0) return lista;
  return [lista[i], ...lista.slice(0, i), ...lista.slice(i + 1)];
}
