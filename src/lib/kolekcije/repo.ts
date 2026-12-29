import "server-only";

import { unstable_cache } from "next/cache";
import { sql } from "@/lib/cms/db";
import { listProducts } from "@/lib/cms/repo";
import { stockSummaryByProduct } from "@/lib/nabavke/repo";
import type { Block, Product } from "@/lib/cms/types";
import {
  ZADANE_POSTAVKE,
  cijeneUKolekciji,
  sanitizeKolekcija,
  sanitizeKolekcije,
  sanitizePostavke,
  type Kolekcija,
  type KolekcijaProizvod,
  type KolekcijaStavka,
  type KorpaPostavke,
} from "./types";

type Row = Record<string, unknown>;

/** Tag za keš javnih stranica kolekcija — admin snimanje/objava proizvoda ga osvježi. */
export const KOLEKCIJE_TAG = "kolekcije";

/* ------------------------------ snimanje ------------------------------ */

async function citaj(key: string): Promise<unknown> {
  const rows = await sql()<Row[]>`SELECT value FROM settings WHERE key = ${key}`;
  if (!rows[0]) return null;
  try {
    return JSON.parse(String(rows[0].value));
  } catch {
    return null;
  }
}

async function pisi(key: string, value: unknown) {
  await sql()`
    INSERT INTO settings (key, value) VALUES (${key}, ${JSON.stringify(value)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
}

export async function listKolekcije(): Promise<Kolekcija[]> {
  return sanitizeKolekcije(await citaj("kolekcije"));
}

export async function getKolekcija(id: string): Promise<Kolekcija | null> {
  return (await listKolekcije()).find((k) => k.id === id) ?? null;
}

export async function getKolekcijaBySlug(slug: string): Promise<Kolekcija | null> {
  return (await listKolekcije()).find((k) => k.slug === slug) ?? null;
}

/** Snimi jednu kolekciju (nova ili izmjena). Slug zauzet drugom kolekcijom → greška. */
export async function saveKolekcija(raw: unknown): Promise<{ ok: true; kolekcija: Kolekcija } | { ok: false; error: string }> {
  const sve = await listKolekcije();
  const now = new Date().toISOString();
  const k = sanitizeKolekcija(raw, now);
  const postojeca = sve.find((x) => x.id === k.id);
  if (sve.some((x) => x.slug === k.slug && x.id !== k.id))
    return { ok: false, error: `Link „/kolekcije/${k.slug}“ već koristi druga kolekcija. Promijeni URL slug.` };
  const nova = { ...k, kreirano: postojeca?.kreirano ?? now, azurirano: now };
  await pisi("kolekcije", postojeca ? sve.map((x) => (x.id === k.id ? nova : x)) : [...sve, nova]);
  return { ok: true, kolekcija: nova };
}

export async function deleteKolekcija(id: string): Promise<void> {
  await pisi("kolekcije", (await listKolekcije()).filter((k) => k.id !== id));
}

export async function duplicateKolekcija(id: string): Promise<Kolekcija | null> {
  const sve = await listKolekcije();
  const k = sve.find((x) => x.id === id);
  if (!k) return null;
  const slugs = new Set(sve.map((x) => x.slug));
  let slug = `${k.slug}-kopija`;
  let i = 2;
  while (slugs.has(slug)) slug = `${k.slug}-kopija-${i++}`;
  const now = new Date().toISOString();
  const kopija = sanitizeKolekcija(
    { ...k, id: "", slug, interniNaziv: `${k.interniNaziv} (kopija)`, status: "draft", kreirano: now, azurirano: now },
    now
  );
  await pisi("kolekcije", [...sve, kopija]);
  return kopija;
}

export async function getKorpaPostavke(): Promise<KorpaPostavke> {
  const raw = await citaj("korpa_postavke");
  return raw ? sanitizePostavke(raw) : { ...ZADANE_POSTAVKE };
}

export async function saveKorpaPostavke(raw: unknown): Promise<KorpaPostavke> {
  const p = sanitizePostavke(raw);
  await pisi("korpa_postavke", p);
  return p;
}

/* --------------------------- podaci proizvoda --------------------------- */

const cist = (s: string) =>
  s
    .replace(/\*\*|__|\+\+|--/g, "")
    .replace(/\s+/g, " ")
    .trim();

function prviBlok(sections: Block[], tip: Block["type"]): Record<string, unknown> | null {
  const b = sections.find((x) => !x.hidden && x.type === tip);
  return b ? (b.data as Record<string, unknown>) : null;
}

function lista(d: Record<string, unknown> | null): string[] {
  if (!d || !Array.isArray(d.items)) return [];
  return (d.items as unknown[]).filter((x): x is string => typeof x === "string" && x.trim() !== "").map(cist);
}

function objavljen(p: Product): boolean {
  return (
    p.status === "published" &&
    Boolean(p.publishedHero) &&
    Boolean(p.publishedSections) &&
    p.publishedData !== null &&
    p.publishedData.cijena !== null
  );
}

/** Stvarne ocjene po proizvodu, JEDNIM upitom (ne po jedan upit za svaki proizvod). */
async function ocjene(): Promise<Map<string, { avg: number; n: number }>> {
  const rows = await sql()<Row[]>`
    SELECT product_id, COUNT(*)::int AS n, AVG(rating)::float AS avg
      FROM reviews
     WHERE deleted_at IS NULL AND status = 'published' AND product_id IS NOT NULL
     GROUP BY product_id`;
  return new Map(rows.map((r) => [String(r.product_id), { n: Number(r.n), avg: Math.round(Number(r.avg) * 10) / 10 }]));
}

export function uKolekcijskiProizvod(
  p: Product,
  stavka: KolekcijaStavka,
  ocj?: { avg: number; n: number }
): KolekcijaProizvod {
  const d = p.publishedData!;
  const h = p.publishedHero!;
  const s = p.publishedSections ?? [];
  const { cijena, redovna, popust } = cijeneUKolekciji(stavka, d.cijena as number, d.staraCijena);
  const galerija = [h.slika, ...(h.galerija ?? []).map((g) => g.url)].filter(
    (u, i, a): u is string => Boolean(u) && a.indexOf(u) === i && !/\.(mp4|webm|mov)$/i.test(u)
  );
  const medijBlok = s.find(
    (b) => !b.hidden && (b.type === "gif" || b.type === "video") && typeof (b.data as Record<string, unknown>).url === "string" && (b.data as Record<string, unknown>).url
  );
  const benefiti = lista(prviBlok(s, "benefiti"));
  const isticanja = prviBlok(s, "isticanja");
  const izIsticanja = Array.isArray(isticanja?.items)
    ? (isticanja!.items as Record<string, unknown>[]).map((x) => cist(String(x?.naslov ?? ""))).filter(Boolean)
    : [];
  const tekst = s.find(
    (b) => !b.hidden && (b.type === "tekst" || b.type === "naslov_tekst") && typeof (b.data as Record<string, unknown>).tekst === "string"
  );
  const opis = tekst ? cist(String((tekst.data as Record<string, unknown>).tekst)).slice(0, 600) : "";
  const varijante = (h.varijante ?? []).map((v) => v.naziv).filter(Boolean);
  const korist = cist(h.naslovLinija2 || benefiti[0] || "").slice(0, 90);
  return {
    id: p.id,
    slug: p.slug,
    naziv: d.naziv || p.naziv,
    slika: h.slika || "",
    slika2: galerija[1] ?? "",
    korist,
    cijena,
    redovna,
    popust,
    rasprodano: p.rasprodano,
    varijante: varijante.length > 1 ? varijante : [],
    trazitiGodine: Boolean(h.trazitiGodineDjeteta),
    ocjena: ocj?.avg ?? 0,
    brojRecenzija: ocj?.n ?? 0,
    istaknut: stavka.istaknut,
    oznaka: stavka.oznaka,
    galerija: galerija.slice(0, 8),
    medij: medijBlok
      ? { tip: medijBlok.type as "gif" | "video", url: String((medijBlok.data as Record<string, unknown>).url) }
      : null,
    benefiti: (benefiti.length ? benefiti : izIsticanja).slice(0, 6),
    opis,
    uKutiji: lista(prviBlok(s, "u_kutiji")).slice(0, 12),
  };
}

/** Proizvodi kolekcije, redom kako ih je admin složio — samo objavljeni, s cijenom. */
export async function kolekcijaProizvodi(k: Kolekcija): Promise<KolekcijaProizvod[]> {
  const [products, ocj] = await Promise.all([listProducts(), ocjene()]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: KolekcijaProizvod[] = [];
  for (const st of k.proizvodi) {
    const p = byId.get(st.productId);
    if (p && objavljen(p)) out.push(uKolekcijskiProizvod(p, st, ocj.get(p.id)));
  }
  return out;
}

export interface KolekcijaStranica {
  kolekcija: Kolekcija;
  proizvodi: KolekcijaProizvod[];
  postavke: KorpaPostavke;
}

/**
 * Sve što javna stranica kolekcije treba, u kešu (5 min ili do snimanja u
 * adminu / objave proizvoda — vidi KOLEKCIJE_TAG). Stranica čita
 * ?proizvod= pa se renderuje po zahtjevu, ali baza se ne pita na svaki
 * pregled (reklame dovode puno posjeta u kratkom roku).
 */
export const getKolekcijaStranica = unstable_cache(
  async (slug: string): Promise<KolekcijaStranica | null> => {
    const k = await getKolekcijaBySlug(slug);
    if (!k || k.status !== "published") return null;
    const [proizvodi, postavke] = await Promise.all([kolekcijaProizvodi(k), getKorpaPostavke()]);
    return { kolekcija: k, proizvodi, postavke };
  },
  ["kolekcija-stranica-v1"],
  { tags: [KOLEKCIJE_TAG], revalidate: 300 }
);

/** Za admin: svi proizvodi (i nacrti) s podacima za odabir u kolekciju. */
export async function adminProizvodi(): Promise<
  {
    id: string;
    slug: string;
    naziv: string;
    slika: string;
    kategorija: string;
    status: string;
    objavljen: boolean;
    cijena: number | null;
    staraCijena: number | null;
    rasprodano: boolean;
    zalihe: number | null;
  }[]
> {
  const [products, stock] = await Promise.all([listProducts(), stockSummaryByProduct().catch(() => [])]);
  const zal = new Map(stock.map((s) => [s.productId, s.raspolozivo]));
  return products.map((p) => {
    const d = p.publishedData;
    return {
      id: p.id,
      slug: p.slug,
      naziv: d?.naziv || p.naziv,
      slika: p.publishedHero?.slika || p.hero.slika || "",
      kategorija: p.shopKategorija,
      status: p.status,
      objavljen: objavljen(p),
      cijena: d?.cijena ?? p.cijena,
      staraCijena: d?.staraCijena ?? p.staraCijena,
      rasprodano: p.rasprodano,
      zalihe: zal.has(p.id) ? (zal.get(p.id) ?? 0) : null,
    };
  });
}
