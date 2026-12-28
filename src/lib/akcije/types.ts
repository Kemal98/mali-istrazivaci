import { CATEGORY_KEYS, type CategoryKey } from "@/lib/home/types";
import { slugify } from "@/lib/cms/slug";

/**
 * Akcijska stranica (/akcija/<slug>) — za carousel reklame: kupac vidi
 * SAMO proizvode iz jedne kategorije, dodaje ih u korpu i naručuje sve
 * odjednom. Obične stranice proizvoda (impulsivna kupovina "PORUČI SADA")
 * se ovim ne mijenjaju.
 *
 * Čuva se kao JSON u `settings` tabeli (ključ "akcije") — bez nove tabele.
 */
export interface Akcija {
  id: string;
  slug: string;
  naslov: string;
  podnaslov: string;
  kategorija: CategoryKey;
  aktivna: boolean;
  /** Opciona akcijska cijena po proizvodu (productId → KM). Nema unosa = obična cijena proizvoda. */
  cijene: Record<string, number>;
}

/** Dostava se plaća jednom po narudžbi iz korpe. */
export const DOSTAVA_KORPA = 10;

/** Proizvod kako ga vidi akcijska stranica (lista i korpa). */
export interface AkcijaProizvod {
  id: string;
  slug: string;
  naziv: string;
  slika: string;
  cijena: number;
  staraCijena: number | null;
  rasprodano: boolean;
  varijante: string[];
  trazitiGodine: boolean;
}

/**
 * Cijena na akcijskoj stranici: akcijska ako je upisana, inače obična.
 * Kad je akcijska upisana, precrtana je stara cijena proizvoda (ili obična,
 * ako stara ne postoji) — samo ako je stvarno veća.
 */
export function akcijskaCijena(
  akcija: Pick<Akcija, "cijene">,
  productId: string,
  cijena: number,
  staraCijena: number | null
): { cijena: number; staraCijena: number | null } {
  const a = akcija.cijene[productId];
  if (!(typeof a === "number" && a > 0)) return { cijena, staraCijena };
  const stara = Math.max(staraCijena ?? 0, cijena);
  return { cijena: a, staraCijena: stara > a ? stara : null };
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";
}

export function sanitizeAkcije(raw: unknown): Akcija[] {
  if (!Array.isArray(raw)) return [];
  const out: Akcija[] = [];
  const slugs = new Set<string>();
  for (const r of raw.slice(0, 50)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const naslov = str(o.naslov, 120);
    let slug = slugify(str(o.slug, 80) || naslov) || "akcija";
    let i = 2;
    const base = slug;
    while (slugs.has(slug)) slug = `${base}-${i++}`;
    slugs.add(slug);
    const kat = str(o.kategorija, 20) as CategoryKey;
    const cijene: Record<string, number> = {};
    if (o.cijene && typeof o.cijene === "object") {
      for (const [k, v] of Object.entries(o.cijene as Record<string, unknown>)) {
        const n = Math.round(Number(v) * 100) / 100;
        if (k && Number.isFinite(n) && n > 0 && n < 100000) cijene[k.slice(0, 64)] = n;
      }
    }
    out.push({
      id: str(o.id, 40) || `akc_${Date.now().toString(36)}_${out.length}`,
      slug,
      naslov: naslov || "Akcija",
      podnaslov: str(o.podnaslov, 300),
      kategorija: CATEGORY_KEYS.includes(kat) ? kat : CATEGORY_KEYS[0],
      aktivna: o.aktivna === true,
      cijene,
    });
  }
  return out;
}
