"use client";

import { useState } from "react";
import { SelectField, TextField, Toggle } from "./fields";
import { CATEGORY_KEYS, CATEGORY_LABELS, type CategoryKey } from "@/lib/home/types";
import { slugify } from "@/lib/cms/slug";
import type { Akcija } from "@/lib/akcije/types";

type Proizvod = {
  id: string;
  naziv: string;
  slika: string;
  kategorija: string;
  cijena: number;
  staraCijena: number | null;
};

const SITE = "https://www.maliistrazivaci.ba";

export default function AkcijeEditor({ initial, proizvodi }: { initial: Akcija[]; proizvodi: Proizvod[] }) {
  const [list, setList] = useState<Akcija[]>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [kopirano, setKopirano] = useState("");

  function izmijeni(id: string, patch: Partial<Akcija>) {
    setList((l) => l.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setMsg(null);
  }

  function nova() {
    const kat: CategoryKey = "bebe";
    const naslov = `Sniženje: ${CATEGORY_LABELS[kat]}`;
    setList((l) => [
      ...l,
      {
        id: `akc_${Date.now().toString(36)}`,
        slug: slugify(`akcija-${kat}`),
        naslov,
        podnaslov: "",
        kategorija: kat,
        aktivna: false,
        cijene: {},
      },
    ]);
    setMsg(null);
  }

  async function snimi() {
    setBusy(true);
    const res = await fetch("/api/admin/akcije", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ akcije: list }),
    });
    setBusy(false);
    if (!res.ok) {
      setMsg({ ok: false, t: "Snimanje nije uspjelo." });
      return;
    }
    const data = (await res.json()) as { akcije: Akcija[] };
    setList(data.akcije);
    setMsg({ ok: true, t: "Snimljeno. Uključene akcije su odmah vidljive na svom linku." });
  }

  async function kopiraj(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setKopirano(url);
      setTimeout(() => setKopirano(""), 2000);
    } catch {}
  }

  return (
    <>
      {msg ? <div className={`adm-note ${msg.ok ? "adm-note-ok" : "adm-note-err"}`}>{msg.t}</div> : null}

      {list.length === 0 ? (
        <div className="adm-card">
          <p className="adm-hint">Još nema akcija. Klikni „+ NOVA AKCIJA“.</p>
        </div>
      ) : null}

      {list.map((a) => {
        const uKategoriji = proizvodi.filter((p) => p.kategorija === a.kategorija);
        const url = `${SITE}/akcija/${a.slug}`;
        return (
          <div className="adm-card" key={a.id}>
            <div className="adm-card-title" style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>
                {a.aktivna ? "🟢" : "⚪"} {a.naslov || "Akcija"}
              </span>
              <button
                type="button"
                className="adm-btn adm-btn-sm adm-btn-danger"
                onClick={() => {
                  if (confirm(`Obrisati akciju „${a.naslov}“? Link prestaje raditi nakon snimanja.`)) {
                    setList((l) => l.filter((x) => x.id !== a.id));
                    setMsg(null);
                  }
                }}
              >
                OBRIŠI
              </button>
            </div>

            <Toggle
              label="Uključena (link radi i kupci je vide)"
              value={a.aktivna}
              onChange={(v) => izmijeni(a.id, { aktivna: v })}
            />

            <div className="adm-row">
              <TextField label="Naslov na stranici" value={a.naslov} onChange={(v) => izmijeni(a.id, { naslov: v })} />
              <SelectField
                label="Kategorija (proizvodi se uzimaju automatski)"
                value={a.kategorija}
                onChange={(v) => izmijeni(a.id, { kategorija: v as CategoryKey })}
                options={CATEGORY_KEYS.map((k) => ({ value: k, label: CATEGORY_LABELS[k] }))}
              />
            </div>
            <TextField
              label="Podnaslov (opciono)"
              value={a.podnaslov}
              onChange={(v) => izmijeni(a.id, { podnaslov: v })}
              placeholder="npr. Najbolje igračke za bebe, sniženo samo ovaj vikend"
            />
            <TextField
              label="Link (dio iza /akcija/)"
              value={a.slug}
              onChange={(v) => izmijeni(a.id, { slug: v.toLowerCase().replace(/\s+/g, "-") })}
              hint="Ovaj link stavljaš u carousel reklamu. Ne mijenjaj ga dok reklama radi."
            />

            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "4px 0 16px" }}>
              <code style={{ fontSize: 13, wordBreak: "break-all" }}>{url}</code>
              <button type="button" className="adm-btn adm-btn-sm" onClick={() => kopiraj(url)}>
                {kopirano === url ? "KOPIRANO ✓" : "KOPIRAJ LINK"}
              </button>
              {a.aktivna ? (
                <a className="adm-btn adm-btn-sm" href={`/akcija/${a.slug}`} target="_blank" rel="noreferrer">
                  OTVORI ↗
                </a>
              ) : null}
            </div>

            <div className="adm-subcard">
              <div className="adm-subcard-head">
                Proizvodi u akciji ({uKategoriji.length}): {CATEGORY_LABELS[a.kategorija]}
              </div>
              <p className="adm-hint" style={{ marginBottom: 10 }}>
                Ovdje su automatski svi OBJAVLJENI proizvodi kojima je u editoru izabrana ova
                kategorija. Akcijsku cijenu upiši samo ako želiš nižu; prazno znači obična cijena.
                Obična stranica proizvoda zadržava svoju cijenu.
              </p>
              {uKategoriji.length === 0 ? (
                <p className="adm-hint">
                  Nema objavljenih proizvoda u ovoj kategoriji. Proizvodu kategoriju biraš u njegovom editoru.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {uKategoriji.map((p) => {
                    const v = a.cijene[p.id];
                    return (
                      <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {p.slika ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={p.slika} alt="" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 6 }} />
                        ) : null}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{p.naziv}</div>
                          <div className="adm-hint">
                            Obična: {p.cijena} KM{p.staraCijena ? ` (stara ${p.staraCijena} KM)` : ""}
                          </div>
                        </div>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          inputMode="decimal"
                          placeholder="akcijska KM"
                          value={v ?? ""}
                          aria-label={`Akcijska cijena: ${p.naziv}`}
                          style={{ width: 120 }}
                          onChange={(e) => {
                            const n = Number(e.target.value.replace(",", "."));
                            const cijene = { ...a.cijene };
                            if (e.target.value === "" || !(n > 0)) delete cijene[p.id];
                            else cijene[p.id] = n;
                            izmijeni(a.id, { cijene });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}

      <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
        <button type="button" className="adm-btn" onClick={nova}>
          + NOVA AKCIJA
        </button>
        <button type="button" className="adm-btn adm-btn-primary" onClick={snimi} disabled={busy}>
          {busy ? "SNIMAM…" : "SNIMI"}
        </button>
      </div>
    </>
  );
}
