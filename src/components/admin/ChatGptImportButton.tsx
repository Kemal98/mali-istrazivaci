"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PRIMJER = `{
  "naziv": "…",
  "hero": { "naslov": "…", "podnaslov": "…" },
  "cijena": 29,
  "sekcije": [
    { "vrsta": "naslov_tekst", "naslov": "…", "tekst": "…" },
    { "vrsta": "slika", "opis": "…", "referenca": "…" }
  ]
}`;

/** "Uvezi iz ChatGPT-a" — zalijepi JSON po CHATGPT_PRODUCT_IMPORT.md, nastaje nacrt proizvoda. */
export default function ChatGptImportButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [gotovo, setGotovo] = useState<{ productId: string; upozorenja: string[] } | null>(null);

  async function run() {
    setBusy(true);
    setErrors([]);
    try {
      const res = await fetch("/api/admin/products/chatgpt-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.productId) {
        setErrors(Array.isArray(data?.errors) ? data.errors : ["Uvoz nije uspio."]);
        return;
      }
      if (!data.upozorenja?.length) {
        router.push(`/admin/products/${data.productId}`);
        return;
      }
      setGotovo({ productId: data.productId, upozorenja: data.upozorenja });
    } catch {
      setErrors(["Nema veze sa serverom — probaj ponovo."]);
    } finally {
      setBusy(false);
    }
  }

  function zatvori() {
    if (busy) return;
    setOpen(false);
    setErrors([]);
    setGotovo(null);
  }

  return (
    <>
      <button type="button" className="adm-btn" onClick={() => setOpen(true)}>
        🤖 UVEZI IZ CHATGPT-A
      </button>
      {open ? (
        <div className="adm-modal-bg" onClick={(e) => e.target === e.currentTarget && zatvori()}>
          <div className="adm-modal adm-modal-lg" role="dialog" aria-modal="true">
            <h2>Uvezi iz ChatGPT-a</h2>
            {gotovo ? (
              <>
                <div className="adm-note" style={{ marginBottom: 10 }}>
                  ✅ Nacrt je napravljen (nije objavljen). Prije objave pogledaj ovo:
                </div>
                <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                  {gotovo.upozorenja.map((u, i) => (
                    <li key={i} className="adm-hint">
                      {u}
                    </li>
                  ))}
                </ul>
                <p className="adm-hint" style={{ marginTop: 10 }}>
                  Opisi slika ostaju vidljivi u editoru (žuta 💡 polja) — kupac ih ne vidi.
                </p>
                <div className="adm-modal-foot">
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    onClick={() => router.push(`/admin/products/${gotovo.productId}`)}
                  >
                    OTVORI PROIZVOD
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="adm-hint" style={{ marginBottom: 10 }}>
                  Zalijepi CIJELI odgovor iz ChatGPT-a (JSON). Nastaje nacrt sa svim
                  sekcijama redom — slike dodaješ sam, ništa se ne objavljuje automatski.
                </p>
                {errors.length ? (
                  <div className="adm-note adm-note-err" style={{ marginBottom: 10 }}>
                    <b>Uvoz nije prošao:</b>
                    <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                      {errors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <textarea
                  rows={18}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={PRIMJER}
                  spellCheck={false}
                  style={{ width: "100%", fontFamily: "ui-monospace, monospace", fontSize: 13 }}
                />
                <div className="adm-modal-foot">
                  <button type="button" className="adm-btn" onClick={zatvori} disabled={busy}>
                    ZATVORI
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    onClick={run}
                    disabled={busy || !text.trim()}
                  >
                    {busy ? "Uvozim…" : "UVEZI SADRŽAJ"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
