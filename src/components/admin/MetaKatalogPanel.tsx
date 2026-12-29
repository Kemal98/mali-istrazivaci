"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Red = {
  id: string;
  naziv: string;
  slika: string;
  cijena: string;
  akcija: string;
  dostupno: boolean;
  ukljucen: boolean;
  imaCijenu: boolean;
  kategorija: string;
  labele: string[];
  greske: string[];
};

export default function MetaKatalogPanel({ feedUrl, redovi }: { feedUrl: string; redovi: Red[] }) {
  const router = useRouter();
  const [kopirano, setKopirano] = useState(false);
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState<"svi" | "ukljuceni" | "greske">("svi");

  async function kopiraj() {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setKopirano(true);
      setTimeout(() => setKopirano(false), 2000);
    } catch {}
  }

  async function postavi(ids: string[], ukljucen: boolean, kljuc: string) {
    setBusy(kljuc);
    await fetch("/api/admin/meta-katalog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, ukljucen }),
    });
    setBusy("");
    router.refresh();
  }

  const prikaz = redovi.filter((r) =>
    filter === "ukljuceni" ? r.ukljucen : filter === "greske" ? r.greske.length > 0 : true
  );
  const iskljuceni = redovi.filter((r) => !r.ukljucen && r.imaCijenu).map((r) => r.id);

  return (
    <div className="adm-card">
      <div className="adm-card-title">Feed</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <code style={{ fontSize: 13, wordBreak: "break-all" }}>{feedUrl}</code>
        <button type="button" className="adm-btn adm-btn-sm" onClick={kopiraj}>
          {kopirano ? "KOPIRANO ✓" : "KOPIRAJ FEED URL"}
        </button>
        <a className="adm-btn adm-btn-sm" href="/api/meta-feed" target="_blank" rel="noreferrer">
          PREGLEDAJ XML FEED ↗
        </a>
        {iskljuceni.length ? (
          <button
            type="button"
            className="adm-btn adm-btn-sm adm-btn-primary"
            disabled={busy !== ""}
            onClick={() => postavi(iskljuceni, true, "sve")}
          >
            {busy === "sve" ? "…" : `UKLJUČI SVE OBJAVLJENE (${iskljuceni.length})`}
          </button>
        ) : null}
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {(
          [
            ["svi", `Svi objavljeni (${redovi.length})`],
            ["ukljuceni", `Uključeni (${redovi.filter((r) => r.ukljucen).length})`],
            ["greske", `Nedostaju podaci (${redovi.filter((r) => r.greske.length).length})`],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" className="adm-tab" data-active={filter === k} onClick={() => setFilter(k)}>
            {l}
          </button>
        ))}
      </div>

      <div style={{ overflowX: "auto" }}>
        <table className="adm-table">
          <thead>
            <tr>
              <th></th>
              <th>Proizvod / ID</th>
              <th>Cijena</th>
              <th>Status</th>
              <th>Oznake</th>
              <th>Provjera</th>
              <th>U feedu</th>
            </tr>
          </thead>
          <tbody>
            {prikaz.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.slika ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={r.slika} alt="" style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 6 }} />
                  ) : null}
                </td>
                <td>
                  <Link href={`/admin/products/${r.id}`} style={{ fontWeight: 700 }}>
                    {r.naziv}
                  </Link>
                  <div className="adm-hint">
                    <code>{r.id}</code>
                  </div>
                </td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {r.akcija ? (
                    <>
                      <s>{r.cijena}</s>
                      <br />
                      <b>{r.akcija}</b>
                    </>
                  ) : (
                    r.cijena
                  )}
                </td>
                <td>{r.dostupno ? "🟢 in stock" : "🔴 out of stock"}</td>
                <td>
                  <code>{[r.kategorija, ...r.labele].join(" ")}</code>
                </td>
                <td style={{ fontSize: 12 }}>
                  {r.greske.length ? (
                    <ul style={{ margin: 0, paddingLeft: 16, color: "#b45309" }}>
                      {r.greske.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  ) : (
                    "✓"
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className={`adm-btn adm-btn-sm${r.ukljucen ? " adm-btn-green" : ""}`}
                    disabled={busy !== "" || (!r.ukljucen && !r.imaCijenu)}
                    onClick={() => postavi([r.id], !r.ukljucen, r.id)}
                  >
                    {busy === r.id ? "…" : r.ukljucen ? "DA" : "NE"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="adm-hint" style={{ marginTop: 10 }}>
        Naziv, opis, posebnu sliku i oznake po proizvodu mijenjaš u editoru proizvoda → tab META KATALOG.
        Feed se osvježava najkasnije za 15 minuta.
      </p>
    </div>
  );
}
