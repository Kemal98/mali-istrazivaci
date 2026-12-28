import "server-only";

import { sql } from "@/lib/cms/db";
import { listProducts } from "@/lib/cms/repo";
import type { Product } from "@/lib/cms/types";
import { akcijskaCijena, sanitizeAkcije, type Akcija, type AkcijaProizvod } from "./types";

type Row = Record<string, unknown>;

export async function listAkcije(): Promise<Akcija[]> {
  const rows = await sql()<Row[]>`SELECT value FROM settings WHERE key = 'akcije'`;
  try {
    return sanitizeAkcije(JSON.parse(String(rows[0]?.value ?? "[]")));
  } catch {
    return [];
  }
}

export async function saveAkcije(list: unknown): Promise<Akcija[]> {
  const clean = sanitizeAkcije(list);
  await sql()`
    INSERT INTO settings (key, value) VALUES ('akcije', ${JSON.stringify(clean)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
  return clean;
}

/** Samo UKLJUČENA akcija — isključena se kupcu ponaša kao da ne postoji. */
export async function getAktivnaAkcija(slug: string): Promise<Akcija | null> {
  return (await listAkcije()).find((a) => a.slug === slug && a.aktivna) ?? null;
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

export function uAkcijskiProizvod(akcija: Akcija, p: Product): AkcijaProizvod {
  const d = p.publishedData!;
  const h = p.publishedHero!;
  const { cijena, staraCijena } = akcijskaCijena(akcija, p.id, d.cijena as number, d.staraCijena);
  const varijante = (h.varijante ?? []).map((v) => v.naziv).filter(Boolean);
  return {
    id: p.id,
    slug: p.slug,
    naziv: d.naziv || p.naziv,
    slika: h.slika || "",
    cijena,
    staraCijena,
    rasprodano: p.rasprodano,
    varijante: varijante.length > 1 ? varijante : [],
    trazitiGodine: Boolean(h.trazitiGodineDjeteta),
  };
}

/** Objavljeni proizvodi iz kategorije akcije — automatski, admin ih ne bira ručno. */
export async function listAkcijaProizvodi(akcija: Akcija): Promise<AkcijaProizvod[]> {
  const all = (await listProducts()).filter(
    (p) => objavljen(p) && p.shopKategorija === akcija.kategorija
  );
  const out = all.map((p) => uAkcijskiProizvod(akcija, p));
  // rasprodani na dno, ostalo kako je u bazi (zadnje uređivani prvi)
  return out.sort((a, b) => Number(a.rasprodano) - Number(b.rasprodano));
}

/** Za admin: svi objavljeni proizvodi po kategoriji (za unos akcijskih cijena). */
export async function listObjavljeniPoKategoriji(): Promise<
  { id: string; naziv: string; slika: string; kategorija: string; cijena: number; staraCijena: number | null }[]
> {
  return (await listProducts())
    .filter((p) => objavljen(p) && p.shopKategorija)
    .map((p) => ({
      id: p.id,
      naziv: p.publishedData!.naziv || p.naziv,
      slika: p.publishedHero!.slika || "",
      kategorija: p.shopKategorija,
      cijena: p.publishedData!.cijena as number,
      staraCijena: p.publishedData!.staraCijena,
    }));
}
