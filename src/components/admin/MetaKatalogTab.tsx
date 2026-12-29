"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TextArea, TextField, Toggle } from "./fields";
import MediaField from "./MediaField";
import { PRAZNE_POSTAVKE, type MetaPostavke } from "@/lib/metaKatalog/feed";
import type { Product } from "@/lib/cms/types";

/**
 * Tab "META KATALOG" u editoru proizvoda. Snima se ODVOJENO od ostatka
 * editora (svoje dugme, odmah važi — ne čeka "Objavi"), jer katalog čita
 * samo već objavljene podatke proizvoda.
 */
export default function MetaKatalogTab({ product }: { product: Product }) {
  const [p, setP] = useState<MetaPostavke | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/meta-katalog?id=${encodeURIComponent(product.id)}`)
      .then((r) => r.json())
      .then((d: { postavke?: MetaPostavke }) => live && setP(d.postavke ?? { ...PRAZNE_POSTAVKE }))
      .catch(() => live && setP({ ...PRAZNE_POSTAVKE }));
    return () => {
      live = false;
    };
  }, [product.id]);

  if (!p) return <div className="adm-card">Učitavam…</div>;

  const set = <K extends keyof MetaPostavke>(k: K, v: MetaPostavke[K]) => {
    setP({ ...p, [k]: v });
    setMsg(null);
  };

  async function snimi() {
    setBusy(true);
    const res = await fetch("/api/admin/meta-katalog", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: product.id, postavke: p }),
    });
    setBusy(false);
    if (res.ok) {
      const d = (await res.json()) as { postavke: MetaPostavke };
      setP(d.postavke);
      setMsg({ ok: true, t: "Snimljeno. Feed se osvježi za najviše 15 minuta." });
    } else setMsg({ ok: false, t: "Snimanje nije uspjelo." });
  }

  const objavljen = product.status === "published" && product.publishedData !== null;
  const naziv = product.publishedData?.naziv || product.naziv;

  return (
    <div className="adm-card">
      <div className="adm-card-title">Meta katalog (Dynamic Product Ads)</div>
      {msg ? <div className={`adm-note ${msg.ok ? "adm-note-ok" : "adm-note-err"}`}>{msg.t}</div> : null}
      {!objavljen ? (
        <div className="adm-note adm-note-err">
          Proizvod nije objavljen — u feed ulaze samo objavljeni proizvodi (sa objavljenom cijenom i slikom).
        </div>
      ) : null}
      <p className="adm-hint" style={{ marginBottom: 12 }}>
        ID u katalogu: <code>{product.id}</code> — isti ID šalje Meta Pixel. Prazna polja ispod znače:
        koristi postojeće podatke proizvoda. Pregled svih: <Link href="/admin/meta-katalog">Meta katalog</Link>.
      </p>

      <Toggle label="Uključi proizvod u Meta katalog" value={p.ukljucen} onChange={(v) => set("ukljucen", v)} />

      <TextField
        label="Poseban naziv za Meta katalog (opciono)"
        value={p.naziv}
        onChange={(v) => set("naziv", v)}
        placeholder={naziv}
        hint="Do 150 znakova. Prazno = naziv proizvoda."
      />
      <TextArea
        label="Poseban kratki opis (opciono)"
        value={p.opis}
        onChange={(v) => set("opis", v)}
        rows={3}
        placeholder="Prazno = SEO opis, pa prvi tekst sa stranice, pa podnaslov."
      />
      <MediaField
        label="Posebna naslovna fotografija za katalog (opciono)"
        value={p.slika}
        onChange={(url) => set("slika", url)}
        accept="image"
        hint="Prazno = glavna slika iz Hero taba. Kvadratna (1:1), bar 500×500 px."
      />
      <TextField
        label="Meta / Google kategorija (opciono)"
        value={p.metaKategorija}
        onChange={(v) => set("metaKategorija", v)}
        placeholder="npr. Toys & Games > Toys > Educational Toys"
        hint="Prazno = zadana po kategoriji shopa (bebe → Baby Toys, edukativno → Educational Toys, ostalo → Toys)."
      />

      <div className="adm-subcard" style={{ marginTop: 10 }}>
        <div className="adm-subcard-head">Oznake za Product Setove</div>
        <p className="adm-hint" style={{ marginBottom: 8 }}>
          U feedu su kao neutralne šifre (custom_label_1–4), kupci i konkurencija ne vide značenje.
        </p>
        <Toggle label="Bestseller (p1)" value={p.bestseller} onChange={(v) => set("bestseller", v)} />
        <Toggle label="Novi proizvod (n1)" value={p.novo} onChange={(v) => set("novo", v)} />
        <Toggle label="Velike zalihe (z1)" value={p.velikeZalihe} onChange={(v) => set("velikeZalihe", v)} />
        <Toggle label="Visoka marža (m1)" value={p.visokaMarza} onChange={(v) => set("visokaMarza", v)} />
      </div>

      <div style={{ marginTop: 14 }}>
        <button type="button" className="adm-btn adm-btn-primary" onClick={snimi} disabled={busy}>
          {busy ? "SNIMAM…" : "SNIMI META POSTAVKE"}
        </button>
      </div>
    </div>
  );
}
