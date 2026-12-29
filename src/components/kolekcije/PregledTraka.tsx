import { FAZA_OPIS, type Faza } from "@/lib/kolekcije/types";

/** Admin pregled kolekcije — i proizvodi otvoreni iz pregleda ostaju u pregledu. */
export const pregledAdresa = (id: string) => `/admin/preview/kolekcija/${encodeURIComponent(id)}`;

/** Crna traka na vrhu admin pregleda kolekcije (i proizvoda otvorenog iz pregleda). */
export default function PregledTraka({ id, faza, proizvod }: { id: string; faza: Faza; proizvod?: string }) {
  return (
    <div style={{ background: "#111", color: "#fff", padding: "8px 14px", fontSize: 13, fontWeight: 700, textAlign: "center" }}>
      PREGLED KOLEKCIJE — {FAZA_OPIS[faza]}
      {proizvod ? ` · proizvod: ${proizvod}` : ""} ·{" "}
      <a href={`/admin/kolekcije/${encodeURIComponent(id)}`} style={{ color: "#ffb96b" }}>
        nazad u editor
      </a>
    </div>
  );
}
