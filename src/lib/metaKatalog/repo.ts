import "server-only";

import { sql } from "@/lib/cms/db";
import { listProducts } from "@/lib/cms/repo";
import { stockSummaryByProduct } from "@/lib/nabavke/repo";
import type { Product } from "@/lib/cms/types";
import {
  PRAZNE_POSTAVKE,
  sanitizePostavke,
  sanitizeSvePostavke,
  type FeedProizvod,
  type MetaPostavke,
} from "./feed";

type Row = Record<string, unknown>;

/*
 * Postavke kataloga se čuvaju kao JSON u `settings` (ključ "meta_katalog",
 * productId → postavke) — bez nove kolone u `products`, pa nije potrebna
 * migracija baze i postojeći uvoz/izvoz/objava proizvoda se ne dira.
 * Ovo su "žive" postavke (kao rasprodano): važe odmah, ne čekaju "Objavi".
 */

export async function getSvePostavke(): Promise<Record<string, MetaPostavke>> {
  const rows = await sql()<Row[]>`SELECT value FROM settings WHERE key = 'meta_katalog'`;
  try {
    return sanitizeSvePostavke(JSON.parse(String(rows[0]?.value ?? "{}")));
  } catch {
    return {};
  }
}

export async function getPostavke(productId: string): Promise<MetaPostavke> {
  return (await getSvePostavke())[productId] ?? { ...PRAZNE_POSTAVKE };
}

async function snimiSve(all: Record<string, MetaPostavke>) {
  await sql()`
    INSERT INTO settings (key, value) VALUES ('meta_katalog', ${JSON.stringify(all)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
}

export async function savePostavke(productId: string, raw: unknown): Promise<MetaPostavke> {
  const all = await getSvePostavke();
  all[productId] = sanitizePostavke(raw);
  await snimiSve(all);
  return all[productId];
}

/** Uključi (ili isključi) više proizvoda odjednom — ostale postavke ostaju. */
export async function postaviUkljucenost(ids: string[], ukljucen: boolean): Promise<void> {
  const all = await getSvePostavke();
  for (const id of ids) all[id] = { ...(all[id] ?? PRAZNE_POSTAVKE), ukljucen };
  await snimiSve(all);
}

function objavljen(p: Product): boolean {
  return p.status === "published" && Boolean(p.publishedHero) && Boolean(p.publishedSections) && p.publishedData !== null;
}

function prviTekst(p: Product): string {
  for (const b of p.publishedSections ?? []) {
    if (b.hidden) continue;
    const d = b.data as Record<string, unknown>;
    if ((b.type === "tekst" || b.type === "naslov_tekst") && typeof d.tekst === "string" && d.tekst.trim())
      return d.tekst;
  }
  return "";
}

/**
 * Svi OBJAVLJENI proizvodi u obliku za feed (uključeni i isključeni —
 * dashboard prikazuje oba; sam feed filtrira na uključene). Namjerno se
 * NE prenosi nabavna cijena ni bilo šta iz narudžbi.
 */
export async function listFeedProizvodi(): Promise<FeedProizvod[]> {
  const [products, postavke, stock] = await Promise.all([
    listProducts(),
    getSvePostavke(),
    stockSummaryByProduct().catch(() => []),
  ]);
  const zalihe = new Map(stock.map((s) => [s.productId, s.raspolozivo]));
  return products.filter(objavljen).map((p) => {
    const d = p.publishedData!;
    const h = p.publishedHero!;
    return {
      id: p.id,
      slug: p.slug,
      naziv: d.naziv || p.naziv,
      cijena: d.cijena,
      staraCijena: d.staraCijena,
      shopKategorija: p.shopKategorija,
      rasprodano: p.rasprodano,
      // isto pravilo kao "Hit proizvodi" na početnoj: rasprodan po zalihama
      // samo ako proizvod UOPŠTE ima partije u sistemu i raspoloživo ≤ 0
      nemaZaliha: zalihe.has(p.id) && (zalihe.get(p.id) ?? 0) <= 0,
      slika: h.slika || "",
      galerija: (h.galerija ?? []).map((g) => g.url).filter(Boolean),
      opisi: [d.seo?.description ?? "", prviTekst(p), h.naslovLinija2 ?? ""],
      postavke: postavke[p.id] ?? { ...PRAZNE_POSTAVKE },
    };
  });
}
