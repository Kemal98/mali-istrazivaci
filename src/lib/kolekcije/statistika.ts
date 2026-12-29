import "server-only";

import { sql } from "@/lib/cms/db";
import { danasSarajevo } from "./types";

type Row = Record<string, unknown>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

export const DOGADJAJI = ["posjeta", "pregled", "korpa", "checkout"] as const;
export type Dogadjaj = (typeof DOGADJAJI)[number];

/** +1 na dnevni brojač. Tiho ne radi dok migracija kolekcije.sql nije pokrenuta. */
export async function zabiljezi(kolekcija: string, dogadjaj: Dogadjaj): Promise<boolean> {
  try {
    await sql()`
      INSERT INTO kolekcije_statistika (kolekcija, dan, dogadjaj, broj)
      VALUES (${kolekcija}, ${danasSarajevo()}, ${dogadjaj}, 1)
      ON CONFLICT (kolekcija, dan, dogadjaj) DO UPDATE SET broj = kolekcije_statistika.broj + 1`;
    return true;
  } catch {
    return false;
  }
}

export interface StatistikaKolekcije {
  /** false = migracija nije pokrenuta (brojači posjeta ne postoje, narudžbe se traže po napomeni). */
  migracija: boolean;
  posjete: number;
  pregledi: number;
  dodavanja: number;
  checkouti: number;
  /** Zaprimljene = sve osim otkazanih. */
  narudzbe: number;
  isporucene: number;
  otkazane: number;
  vracene: number;
  artikli: number;
  prihod: number;
  prihodIsporuceno: number;
  aov: number;
  artikalaPoNarudzbi: number;
  /** narudžbe / posjete × 100 (null kad nema brojača posjeta). */
  konverzija: number | null;
  topProizvodi: { naziv: string; kolicina: number; prihod: number }[];
}

/** Statistika jedne kolekcije za period [od, do] (Sarajevo datumi, uključivo). Samo stvarni podaci. */
export async function statistikaKolekcije(
  slug: string,
  naslov: string,
  od: string,
  doDana: string
): Promise<StatistikaKolekcije> {
  const db = sql();

  let migracija = true;
  let brojaci: Row[] = [];
  try {
    brojaci = await db<Row[]>`
      SELECT dogadjaj, SUM(broj)::int AS broj FROM kolekcije_statistika
       WHERE kolekcija = ${slug} AND dan BETWEEN ${od} AND ${doDana}
       GROUP BY dogadjaj`;
  } catch {
    migracija = false;
  }
  const b = (d: Dogadjaj) => n(brojaci.find((r) => r.dogadjaj === d)?.broj);

  // Stavke narudžbi iz ove kolekcije: po koloni (nakon migracije) ili po
  // napomeni koju korpa uvijek upisuje ("Kolekcija: <naslov> · stavka i/n").
  const stavke = migracija
    ? await db<Row[]>`
        SELECT id, linked_order_id, status, product_name, quantity, subtotal
          FROM orders
         WHERE deleted_at IS NULL AND kolekcija = ${slug}
           AND ((created_at::timestamptz) AT TIME ZONE 'Europe/Sarajevo')::date BETWEEN ${od}::date AND ${doDana}::date`
    : await db<Row[]>`
        SELECT id, linked_order_id, status, product_name, quantity, subtotal
          FROM orders
         WHERE deleted_at IS NULL AND note LIKE ${`Kolekcija: ${naslov} · stavka %`}
           AND ((created_at::timestamptz) AT TIME ZONE 'Europe/Sarajevo')::date BETWEEN ${od}::date AND ${doDana}::date`;

  const aktivne = stavke.filter((s) => s.status !== "CANCELLED");
  // Narudžba = glavni red; stavka bez glavnog reda u ovoj kolekciji (npr.
  // kupljena iz druge kolekcije u istoj korpi) se broji uz svoju narudžbu.
  const glavne = new Set(aktivne.map((s) => (s.linked_order_id ? String(s.linked_order_id) : String(s.id))));
  const isporuceneSet = new Set(
    stavke
      .filter((s) => s.status === "DELIVERED")
      .map((s) => (s.linked_order_id ? String(s.linked_order_id) : String(s.id)))
  );
  const otkazane = new Set(
    stavke.filter((s) => s.status === "CANCELLED" && !s.linked_order_id).map((s) => String(s.id))
  ).size;
  const vracene = new Set(
    stavke.filter((s) => s.status === "RETURNED" && !s.linked_order_id).map((s) => String(s.id))
  ).size;
  const artikli = aktivne.reduce((s, x) => s + n(x.quantity), 0);
  const prihod = r2(aktivne.reduce((s, x) => s + n(x.subtotal), 0));
  const prihodIsporuceno = r2(stavke.filter((s) => s.status === "DELIVERED").reduce((s, x) => s + n(x.subtotal), 0));

  const top = new Map<string, { kolicina: number; prihod: number }>();
  for (const s of aktivne) {
    const t = top.get(String(s.product_name)) ?? { kolicina: 0, prihod: 0 };
    t.kolicina += n(s.quantity);
    t.prihod = r2(t.prihod + n(s.subtotal));
    top.set(String(s.product_name), t);
  }

  const narudzbe = glavne.size;
  const posjete = b("posjeta");
  return {
    migracija,
    posjete,
    pregledi: b("pregled"),
    dodavanja: b("korpa"),
    checkouti: b("checkout"),
    narudzbe,
    isporucene: isporuceneSet.size,
    otkazane,
    vracene,
    artikli,
    prihod,
    prihodIsporuceno,
    aov: narudzbe ? r2(prihod / narudzbe) : 0,
    artikalaPoNarudzbi: narudzbe ? Math.round((artikli / narudzbe) * 10) / 10 : 0,
    konverzija: migracija && posjete ? Math.round((narudzbe / posjete) * 1000) / 10 : null,
    topProizvodi: [...top.entries()]
      .map(([naziv, v]) => ({ naziv, ...v }))
      .sort((a, z) => z.prihod - a.prihod)
      .slice(0, 10),
  };
}
