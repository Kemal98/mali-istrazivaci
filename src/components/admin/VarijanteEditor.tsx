"use client";

import { ColorField, TextField } from "./fields";
import { novaVarijanta, type ProductVariant } from "@/lib/cms/types";

/**
 * Varijante proizvoda (npr. boja — "Plava (za dječake)" / "Roza (za
 * djevojčice)") — kupac na stranici bira TAČNO JEDNU prije narudžbe
 * (vidi VariantPicker.tsx), izbor ide u napomenu narudžbe. Ne utiče na
 * cijenu ni zalihe — čisto obilježavanje izbora za pripremu/slanje.
 * Isti vizuelni obrazac kao PaketiEditor.tsx (↑↓✕ + "DODAJ"), samo bez
 * cijene/količine.
 */
export default function VarijanteEditor({
  varijante,
  onChange,
}: {
  varijante: ProductVariant[];
  onChange: (items: ProductVariant[]) => void;
}) {
  function setItem(i: number, patch: Partial<ProductVariant>) {
    onChange(varijante.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= varijante.length) return;
    const next = [...varijante];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }
  function remove(i: number) {
    onChange(varijante.filter((_, j) => j !== i));
  }

  return (
    <div className="adm-card">
      <div className="adm-card-title">Varijante (npr. boja)</div>
      <p className="adm-hint" style={{ margin: "10px 0" }}>
        Kupac na stranici bira TAČNO JEDNU varijantu prije narudžbe (npr.
        boju) — izbor se upisuje u napomenu narudžbe, ne utiče na cijenu ni
        zalihe. Manje od 2 varijante = birač se ne prikazuje.
      </p>

      {varijante.map((v, i) => (
        <div key={v.id} className="adm-subcard">
          <div className="adm-subcard-head">
            <b>Varijanta {i + 1}</b>
            <div style={{ display: "flex", gap: 4 }}>
              <button
                type="button"
                className="adm-btn adm-btn-icon"
                title="Pomjeri gore"
                onClick={() => move(i, -1)}
                disabled={i === 0}
              >
                ↑
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-icon"
                title="Pomjeri dolje"
                onClick={() => move(i, 1)}
                disabled={i === varijante.length - 1}
              >
                ↓
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-icon adm-btn-danger"
                title="Obriši varijantu"
                onClick={() => remove(i)}
              >
                ✕
              </button>
            </div>
          </div>
          <div className="adm-row">
            <TextField
              label="Naziv"
              value={v.naziv}
              onChange={(val) => setItem(i, { naziv: val })}
              placeholder="npr. Plava (za dječake)"
            />
            <ColorField
              label="Boja (kružić u biraču)"
              value={v.boja}
              onChange={(val) => setItem(i, { boja: val })}
            />
          </div>
        </div>
      ))}

      <button
        type="button"
        className="adm-btn adm-btn-sm"
        style={{ marginTop: varijante.length ? 10 : 0 }}
        onClick={() => onChange([...varijante, novaVarijanta()])}
      >
        + DODAJ VARIJANTU
      </button>
    </div>
  );
}
