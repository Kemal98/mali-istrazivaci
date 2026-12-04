"use client";

import { useVariant } from "@/components/VariantContext";
import type { ProductVariant } from "@/lib/cms/types";

// Birač varijante (npr. boje) u hero sekciji — kupac bira tačno jednu,
// izbor ide u VariantContext, čita ga CmsCheckout (modal) i upiše u
// napomenu narudžbe. Ne prikazuje se ako proizvod ima manje od 2 varijante.
export default function VariantPicker({ varijante }: { varijante: ProductVariant[] }) {
  const { varijanta, setVarijanta } = useVariant();

  return (
    <div className="dawn-varijante" role="radiogroup" aria-label="Izaberi boju">
      {varijante.map((v) => {
        const active = varijanta?.id === v.id;
        return (
          <button
            key={v.id}
            type="button"
            className={`dawn-varijanta${active ? " is-active" : ""}`}
            aria-pressed={active}
            onClick={() => setVarijanta(v)}
          >
            <span className="dawn-varijanta-swatch" style={{ background: v.boja }} aria-hidden="true" />
            {v.naziv}
          </button>
        );
      })}
    </div>
  );
}
