"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import ConfirmModal from "./ConfirmModal";
import { NumberField, Toggle } from "./fields";
import { faza, type Faza, type Kolekcija, type KorpaPostavke } from "@/lib/kolekcije/types";

const SITE = "https://www.maliistrazivaci.ba";

export const FAZA_LABEL: Record<Faza, { t: string; cls: string }> = {
  aktivna: { t: "Objavljena", cls: "adm-badge-pub" },
  nacrt: { t: "Nacrt", cls: "adm-badge-draft" },
  uskoro: { t: "Počinje kasnije", cls: "adm-badge-draft" },
  zavrsena: { t: "Završena", cls: "adm-badge-hidden" },
  arhivirana: { t: "Arhivirana", cls: "adm-badge-hidden" },
};

export async function kopirajTekst(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
}

export default function KolekcijeLista({
  initial,
  postavke: pocetne,
  brojProizvoda,
}: {
  initial: Kolekcija[];
  postavke: KorpaPostavke;
  /** Koliko je OBJAVLJENIH proizvoda u svakoj kolekciji (vidi kupac). */
  brojProizvoda: Record<string, number>;
}) {
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [q, setQ] = useState("");
  const [prikaziArhivu, setPrikaziArhivu] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [kopirano, setKopirano] = useState("");
  const [brisanje, setBrisanje] = useState<Kolekcija | null>(null);
  const [postavke, setPostavke] = useState(pocetne);
  const [postavkeMsg, setPostavkeMsg] = useState("");

  const prikaz = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list
      .filter((k) => (prikaziArhivu ? true : k.status !== "archived"))
      .filter((k) => !s || `${k.interniNaziv} ${k.naslov} ${k.slug}`.toLowerCase().includes(s))
      .sort((a, z) => z.azurirano.localeCompare(a.azurirano));
  }, [list, q, prikaziArhivu]);

  async function snimi(k: Kolekcija, poruka: string) {
    setBusy(k.id);
    const res = await fetch("/api/admin/kolekcije", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kolekcija: k }),
    });
    const data = (await res.json().catch(() => ({}))) as { kolekcija?: Kolekcija; error?: string };
    setBusy("");
    if (!res.ok || !data.kolekcija) return setMsg({ ok: false, t: data.error || "Snimanje nije uspjelo." });
    setList((l) => l.map((x) => (x.id === k.id ? data.kolekcija! : x)));
    setMsg({ ok: true, t: poruka });
  }

  async function nova() {
    setBusy("nova");
    const res = await fetch("/api/admin/kolekcije", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kolekcija: { interniNaziv: "Nova kolekcija", naslov: "Nova kolekcija", slug: `kolekcija-${Date.now().toString(36)}` },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { kolekcija?: Kolekcija; error?: string };
    setBusy("");
    if (!data.kolekcija) return setMsg({ ok: false, t: data.error || "Nije uspjelo." });
    router.push(`/admin/kolekcije/${data.kolekcija.id}`);
  }

  async function dupliraj(k: Kolekcija) {
    setBusy(k.id);
    const res = await fetch(`/api/admin/kolekcije/${k.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ akcija: "dupliraj" }),
    });
    const data = (await res.json().catch(() => ({}))) as { kolekcija?: Kolekcija };
    setBusy("");
    if (!data.kolekcija) return setMsg({ ok: false, t: "Dupliranje nije uspjelo." });
    setList((l) => [...l, data.kolekcija!]);
    setMsg({ ok: true, t: `Napravljena kopija „${data.kolekcija.interniNaziv}“ (nacrt).` });
  }

  async function obrisi(k: Kolekcija) {
    setBusy(k.id);
    const res = await fetch(`/api/admin/kolekcije/${k.id}`, { method: "DELETE" });
    setBusy("");
    setBrisanje(null);
    if (!res.ok) return setMsg({ ok: false, t: "Brisanje nije uspjelo." });
    setList((l) => l.filter((x) => x.id !== k.id));
    setMsg({ ok: true, t: `Kolekcija „${k.interniNaziv}“ je obrisana. Proizvodi i narudžbe su netaknuti.` });
  }

  async function snimiPostavke() {
    setPostavkeMsg("");
    const res = await fetch("/api/admin/kolekcije", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postavke }),
    });
    const data = (await res.json().catch(() => ({}))) as { postavke?: KorpaPostavke };
    if (data.postavke) setPostavke(data.postavke);
    setPostavkeMsg(res.ok ? "Snimljeno ✓" : "Snimanje nije uspjelo.");
  }

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Kolekcije</h1>
          <p>
            Prodajne stranice s više proizvoda i zajedničkom korpom (za carousel reklame). Kupac dodaje više
            proizvoda i naručuje sve odjednom, a dostava se plaća jednom. Pojedinačne stranice proizvoda ostaju
            kakve jesu.
          </p>
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn adm-btn-primary" onClick={nova} disabled={busy === "nova"}>
            + NOVA KOLEKCIJA
          </button>
        </div>
      </div>

      {msg ? <div className={`adm-note ${msg.ok ? "adm-note-ok" : "adm-note-err"}`}>{msg.t}</div> : null}

      <div className="adm-card">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <input
            type="search"
            className="adm-input"
            placeholder="Traži kolekciju…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ flex: "1 1 240px", padding: "9px 12px", border: "1px solid #d6d9de", borderRadius: 8 }}
          />
          <Toggle label="Prikaži i arhivirane" value={prikaziArhivu} onChange={setPrikaziArhivu} />
        </div>

        {prikaz.length === 0 ? (
          <p className="adm-hint">{list.length ? "Nema kolekcija za ovu pretragu." : "Još nema kolekcija. Klikni „+ NOVA KOLEKCIJA“."}</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Kolekcija</th>
                  <th>Status</th>
                  <th>Proizvoda</th>
                  <th>Period</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {prikaz.map((k) => {
                  const f = faza(k);
                  const url = `${SITE}/kolekcije/${k.slug}`;
                  return (
                    <tr key={k.id}>
                      <td>
                        <Link href={`/admin/kolekcije/${k.id}`} className="adm-cell-link">
                          <b>{k.interniNaziv}</b>
                        </Link>
                        <div className="adm-hint">/kolekcije/{k.slug}</div>
                      </td>
                      <td>
                        <span className={`adm-badge ${FAZA_LABEL[f].cls}`}>{FAZA_LABEL[f].t}</span>
                      </td>
                      <td>
                        {brojProizvoda[k.id] ?? 0}
                        {k.proizvodi.length !== (brojProizvoda[k.id] ?? 0) ? (
                          <span className="adm-hint"> / {k.proizvodi.length} odabrano</span>
                        ) : null}
                      </td>
                      <td className="adm-hint">
                        {k.pocetak || k.kraj ? `${k.pocetak || "…"} → ${k.kraj || "…"}` : "bez roka"}
                      </td>
                      <td>
                        <div className="adm-cell-actions" style={{ flexWrap: "wrap" }}>
                          <Link className="adm-btn adm-btn-sm" href={`/admin/kolekcije/${k.id}`}>
                            UREDI
                          </Link>
                          <a className="adm-btn adm-btn-sm" href={`/admin/preview/kolekcija/${k.id}`} target="_blank" rel="noreferrer">
                            PREGLED
                          </a>
                          <button
                            type="button"
                            className="adm-btn adm-btn-sm"
                            onClick={async () => {
                              if (await kopirajTekst(url)) {
                                setKopirano(k.id);
                                setTimeout(() => setKopirano(""), 2000);
                              }
                            }}
                          >
                            {kopirano === k.id ? "KOPIRANO ✓" : "KOPIRAJ URL"}
                          </button>
                          <Link className="adm-btn adm-btn-sm" href={`/admin/kolekcije/${k.id}/statistika`}>
                            STATISTIKA
                          </Link>
                          <button type="button" className="adm-btn adm-btn-sm" disabled={busy === k.id} onClick={() => dupliraj(k)}>
                            DUPLIRAJ
                          </button>
                          {k.status === "archived" ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm"
                              disabled={busy === k.id}
                              onClick={() => snimi({ ...k, status: "draft" }, "Vraćeno iz arhive kao nacrt.")}
                            >
                              VRATI
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="adm-btn adm-btn-sm"
                              disabled={busy === k.id}
                              onClick={() => snimi({ ...k, status: "archived" }, "Arhivirano — link više ne radi, podaci ostaju.")}
                            >
                              ARHIVIRAJ
                            </button>
                          )}
                          <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" onClick={() => setBrisanje(k)}>
                            OBRIŠI
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Postavke korpe (važi za sve kolekcije)</div>
        <p className="adm-hint" style={{ marginTop: 0 }}>
          Dostava je 10 KM jednom po narudžbi. Besplatna dostava je isključena dok je ovdje ne uključiš.
        </p>
        <Toggle
          label="Besplatna dostava iznad određenog iznosa"
          value={postavke.besplatnaDostava}
          onChange={(v) => setPostavke((p) => ({ ...p, besplatnaDostava: v }))}
        />
        {postavke.besplatnaDostava ? (
          <div className="adm-row">
            <NumberField
              label="Minimalni iznos proizvoda za besplatnu dostavu (KM)"
              value={postavke.pragBesplatne || null}
              onChange={(v) => setPostavke((p) => ({ ...p, pragBesplatne: v ?? 0 }))}
              hint={postavke.pragBesplatne > 0 ? undefined : "Upiši iznos — bez iznosa besplatna dostava ne važi."}
            />
            <div style={{ paddingTop: 22 }}>
              <Toggle
                label="Prikaži traku „Još samo X KM do besplatne dostave“"
                value={postavke.prikaziIndikator}
                onChange={(v) => setPostavke((p) => ({ ...p, prikaziIndikator: v }))}
              />
            </div>
          </div>
        ) : null}
        <Toggle
          label="Prikaži preporučene proizvode u korpi (do 3 iz iste kolekcije)"
          value={postavke.prikaziPreporuke}
          onChange={(v) => setPostavke((p) => ({ ...p, prikaziPreporuke: v }))}
        />
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
          <button type="button" className="adm-btn adm-btn-primary" onClick={snimiPostavke}>
            SNIMI POSTAVKE KORPE
          </button>
          {postavkeMsg ? <span className="adm-hint">{postavkeMsg}</span> : null}
        </div>
      </div>

      {brisanje ? (
        <ConfirmModal
          title="Obrisati kolekciju?"
          text={`„${brisanje.interniNaziv}“ će biti trajno obrisana i link /kolekcije/${brisanje.slug} prestaje raditi. Proizvodi i narudžbe ostaju netaknuti. Ako je samo želiš skloniti, bolje ARHIVIRAJ.`}
          busy={busy === brisanje.id}
          confirmLabel="OBRIŠI"
          danger
          onConfirm={() => obrisi(brisanje)}
          onCancel={() => setBrisanje(null)}
        />
      ) : null}
    </>
  );
}
