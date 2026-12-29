"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import MediaField from "./MediaField";
import { DateField, TextArea, TextField } from "./fields";
import { FAZA_LABEL, kopirajTekst } from "./KolekcijeLista";
import { CATEGORY_KEYS, CATEGORY_LABELS, type CategoryKey } from "@/lib/home/types";
import {
  carouselLink,
  cijeneUKolekciji,
  faza,
  type Kolekcija,
  type KolekcijaStavka,
  type Oznaka,
} from "@/lib/kolekcije/types";

const SITE = "https://www.maliistrazivaci.ba";

export type AdminProizvod = {
  id: string;
  slug: string;
  naziv: string;
  slika: string;
  kategorija: string;
  status: string;
  objavljen: boolean;
  cijena: number | null;
  staraCijena: number | null;
  rasprodano: boolean;
  zalihe: number | null;
};

const katLabel = (k: string) => CATEGORY_LABELS[k as CategoryKey] ?? "Bez kategorije";
const km = (n: number | null) => (n === null ? "—" : `${n} KM`);

function Zalihe({ p }: { p: AdminProizvod }) {
  if (p.rasprodano) return <span className="adm-badge adm-badge-hidden">Rasprodano</span>;
  if (p.zalihe === null) return <span className="adm-hint">zalihe se ne prate</span>;
  return <span className={p.zalihe <= 0 ? "adm-badge adm-badge-hidden" : "adm-hint"}>{p.zalihe} kom</span>;
}

function StavkaRed({
  st,
  p,
  kolekcija,
  onChange,
  onRemove,
}: {
  st: KolekcijaStavka;
  p: AdminProizvod | undefined;
  kolekcija: Kolekcija;
  onChange: (patch: Partial<KolekcijaStavka>) => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: st.productId,
  });
  const [kopirano, setKopirano] = useState(false);
  const c = p?.cijena != null ? cijeneUKolekciji(st, p.cijena, p.staraCijena) : null;
  const ignorisana = st.akcijskaCijena !== null && p?.cijena != null && st.akcijskaCijena >= p.cijena;

  return (
    <div
      ref={setNodeRef}
      className="kol-adm-stavka"
      data-dragging={isDragging ? "true" : "false"}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 5 : undefined }}
    >
      <button type="button" ref={setActivatorNodeRef} className="adm-drag" aria-label="Premjesti" {...attributes} {...listeners}>
        ⠿
      </button>
      {p?.slika ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={p.slika} alt="" className="adm-thumb" />
      ) : (
        <span className="adm-thumb-empty" />
      )}
      <div className="kol-adm-stavka-info">
        <b>{p?.naziv ?? "Obrisan proizvod"}</b>
        <div className="adm-hint">
          {p ? katLabel(p.kategorija) : ""} ·{" "}
          {c ? (
            <>
              {c.redovna ? <s>{c.redovna} KM</s> : null} <b>{c.cijena} KM</b>
              {c.popust ? ` (−${c.popust}%)` : ""}
            </>
          ) : (
            "bez cijene"
          )}{" "}
          · {p ? <Zalihe p={p} /> : null}
        </div>
        {!p || !p.objavljen ? (
          <div className="adm-note adm-note-err" style={{ margin: "4px 0 0", padding: "4px 8px" }}>
            Proizvod nije objavljen — kupci ga ne vide u kolekciji dok ga ne objaviš.
          </div>
        ) : null}
        <div className="kol-adm-stavka-kontrole">
          <label className="adm-check">
            <input type="checkbox" checked={st.istaknut} onChange={(e) => onChange({ istaknut: e.target.checked })} />
            Istaknut
          </label>
          <select value={st.oznaka} onChange={(e) => onChange({ oznaka: e.target.value as Oznaka })} aria-label="Oznaka">
            <option value="">bez oznake</option>
            <option value="bestseller">🔥 Najprodavanije</option>
            <option value="novo">Novo</option>
          </select>
          <label className="kol-adm-cijena">
            Cijena u kolekciji
            <input
              type="number"
              step="0.01"
              min={0}
              placeholder={p?.cijena != null ? String(p.cijena) : ""}
              value={st.akcijskaCijena ?? ""}
              onChange={(e) => onChange({ akcijskaCijena: e.target.value === "" ? null : Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={!p}
            onClick={async () => {
              if (p && (await kopirajTekst(carouselLink(SITE, kolekcija.slug, p.slug)))) {
                setKopirano(true);
                setTimeout(() => setKopirano(false), 2000);
              }
            }}
            title={p ? carouselLink(SITE, kolekcija.slug, p.slug) : ""}
          >
            {kopirano ? "KOPIRANO ✓" : "KOPIRAJ LINK ZA CAROUSEL"}
          </button>
          <button type="button" className="adm-btn adm-btn-sm adm-btn-danger" onClick={onRemove}>
            UKLONI
          </button>
        </div>
        {ignorisana ? (
          <span className="adm-hint" style={{ color: "#b45309" }}>
            Cijena u kolekciji mora biti niža od redovne ({p?.cijena} KM) — dok nije, važi redovna.
          </span>
        ) : null}
      </div>
    </div>
  );
}

export default function KolekcijaEditor({ initial, proizvodi }: { initial: Kolekcija; proizvodi: AdminProizvod[] }) {
  const [k, setK] = useState(initial);
  const [sacuvano, setSacuvano] = useState(JSON.stringify(initial));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [kopiranUrl, setKopiranUrl] = useState(false);
  // birač proizvoda
  const [q, setQ] = useState("");
  const [kat, setKat] = useState("");
  const [samoSnizeni, setSamoSnizeni] = useState(false);
  const [samoObjavljeni, setSamoObjavljeni] = useState(true);
  const [oznaceni, setOznaceni] = useState<string[]>([]);

  const izmijenjeno = JSON.stringify(k) !== sacuvano;
  useEffect(() => {
    if (!izmijenjeno) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [izmijenjeno]);

  const byId = useMemo(() => new Map(proizvodi.map((p) => [p.id, p])), [proizvodi]);
  const uKolekciji = useMemo(() => new Set(k.proizvodi.map((s) => s.productId)), [k.proizvodi]);
  const kandidati = useMemo(() => {
    const s = q.trim().toLowerCase();
    return proizvodi.filter(
      (p) =>
        !uKolekciji.has(p.id) &&
        (!samoObjavljeni || p.objavljen) &&
        (!kat || p.kategorija === kat) &&
        (!samoSnizeni || (p.staraCijena !== null && p.cijena !== null && p.staraCijena > p.cijena)) &&
        (!s || `${p.naziv} ${p.slug}`.toLowerCase().includes(s))
    );
  }, [proizvodi, uKolekciji, q, kat, samoSnizeni, samoObjavljeni]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const set = (patch: Partial<Kolekcija>) => {
    setK((x) => ({ ...x, ...patch }));
    setMsg(null);
  };
  const setStavka = (id: string, patch: Partial<KolekcijaStavka>) =>
    set({ proizvodi: k.proizvodi.map((s) => (s.productId === id ? { ...s, ...patch } : s)) });

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = k.proizvodi.findIndex((s) => s.productId === e.active.id);
    const to = k.proizvodi.findIndex((s) => s.productId === e.over!.id);
    if (from >= 0 && to >= 0) set({ proizvodi: arrayMove(k.proizvodi, from, to) });
  }

  function dodajOznacene() {
    const novi = oznaceni
      .filter((id) => !uKolekciji.has(id))
      .map((productId): KolekcijaStavka => ({ productId, istaknut: false, oznaka: "", akcijskaCijena: null }));
    set({ proizvodi: [...k.proizvodi, ...novi] });
    setOznaceni([]);
  }

  async function snimi(status?: Kolekcija["status"]) {
    setBusy(true);
    const za = status ? { ...k, status } : k;
    const res = await fetch("/api/admin/kolekcije", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kolekcija: za }),
    });
    const data = (await res.json().catch(() => ({}))) as { kolekcija?: Kolekcija; error?: string };
    setBusy(false);
    if (!res.ok || !data.kolekcija) return setMsg({ ok: false, t: data.error || "Snimanje nije uspjelo." });
    setK(data.kolekcija);
    setSacuvano(JSON.stringify(data.kolekcija));
    const f = faza(data.kolekcija);
    setMsg({
      ok: true,
      t:
        f === "aktivna"
          ? "Snimljeno — kolekcija je objavljena i izmjene su odmah vidljive na linku."
          : f === "nacrt"
            ? "Snimljeno kao nacrt — kupci je ne vide dok je ne objaviš."
            : `Snimljeno. Status: ${FAZA_LABEL[f].t}.`,
    });
  }

  const f = faza(k);
  const url = `${SITE}/kolekcije/${k.slug}`;
  const vidljivih = k.proizvodi.filter((s) => byId.get(s.productId)?.objavljen).length;
  const sviOznaceni = kandidati.length > 0 && kandidati.every((p) => oznaceni.includes(p.id));

  return (
    <>
      <div className="adm-head">
        <div>
          <Link href="/admin/kolekcije" className="adm-hint">
            ← Sve kolekcije
          </Link>
          <h1 style={{ marginTop: 4 }}>
            {k.interniNaziv} <span className={`adm-badge ${FAZA_LABEL[f].cls}`}>{FAZA_LABEL[f].t}</span>
          </h1>
          <p>
            {vidljivih} {vidljivih === 1 ? "proizvod" : "proizvoda"} vidljivo kupcima
            {izmijenjeno ? " · ima nesnimljenih izmjena" : ""}
          </p>
        </div>
        <div className="adm-head-actions" style={{ flexWrap: "wrap" }}>
          <a className="adm-btn" href={`/admin/preview/kolekcija/${k.id}`} target="_blank" rel="noreferrer">
            PREGLED ↗
          </a>
          <button
            type="button"
            className="adm-btn"
            onClick={async () => {
              if (await kopirajTekst(url)) {
                setKopiranUrl(true);
                setTimeout(() => setKopiranUrl(false), 2000);
              }
            }}
          >
            {kopiranUrl ? "KOPIRANO ✓" : "KOPIRAJ URL"}
          </button>
          <Link className="adm-btn" href={`/admin/kolekcije/${k.id}/statistika`}>
            STATISTIKA
          </Link>
          <button type="button" className="adm-btn" disabled={busy} onClick={() => snimi()}>
            SNIMI
          </button>
          {k.status === "published" ? (
            <button type="button" className="adm-btn" disabled={busy} onClick={() => snimi("draft")}>
              VRATI U NACRT
            </button>
          ) : (
            <button type="button" className="adm-btn adm-btn-green" disabled={busy} onClick={() => snimi("published")}>
              {k.status === "archived" ? "VRATI IZ ARHIVE I OBJAVI" : "OBJAVI"}
            </button>
          )}
        </div>
      </div>

      {msg ? <div className={`adm-note ${msg.ok ? "adm-note-ok" : "adm-note-err"}`}>{msg.t}</div> : null}

      <div className="adm-card">
        <div className="adm-card-title">Osnovno</div>
        <div className="adm-row">
          <TextField
            label="Interni naziv (vidiš samo ti)"
            value={k.interniNaziv}
            onChange={(v) => set({ interniNaziv: v })}
            placeholder="npr. Bebe — decembar carousel"
          />
          <TextField
            label="Javni naslov (vidi kupac)"
            value={k.naslov}
            onChange={(v) => set({ naslov: v })}
            placeholder="npr. Najbolje igračke za bebe"
          />
        </div>
        <TextField
          label="URL slug (dio iza /kolekcije/)"
          value={k.slug}
          onChange={(v) => set({ slug: v.toLowerCase().replace(/\s+/g, "-") })}
          hint={`${url} — ne mijenjaj dok reklama radi, stari link prestaje raditi.`}
        />
        <TextArea
          label="Kratki opis (ispod naslova)"
          value={k.opis}
          onChange={(v) => set({ opis: v })}
          rows={2}
          placeholder="npr. Igračke koje razvijaju motoriku i čula — odaberi više i plati dostavu samo jednom."
        />
        <TextField
          label="Promo poruka (opciono, istaknuta traka)"
          value={k.promoPoruka}
          onChange={(v) => set({ promoPoruka: v })}
          placeholder="npr. Sniženje traje do nedjelje"
          hint="Samo stvarne informacije — bez lažnih odbrojavanja i izmišljenih zaliha."
        />
        <div className="adm-row">
          <DateField
            label="Početak (opciono)"
            value={k.pocetak}
            onChange={(v) => set({ pocetak: v })}
            hint="Prazno = odmah nakon objave."
          />
          <DateField
            label="Kraj — zadnji dan (opciono)"
            value={k.kraj}
            onChange={(v) => set({ kraj: v })}
            hint="Nakon ovog dana kolekcija ne prima narudžbe."
          />
        </div>
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Proizvodi u kolekciji ({k.proizvodi.length})</div>
        <p className="adm-hint" style={{ marginTop: 0 }}>
          Povuci ⠿ za redoslijed. Naziv, slike, cijena i zalihe se uvijek čitaju iz proizvoda — izmjena proizvoda važi
          odmah u svim kolekcijama. „Cijena u kolekciji“ je opciona niža cijena samo ovdje.
        </p>
        {k.proizvodi.length === 0 ? (
          <p className="adm-hint">Još nema proizvoda — dodaj ih ispod.</p>
        ) : (
          <DndContext id="kolekcija-proizvodi" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={k.proizvodi.map((s) => s.productId)} strategy={verticalListSortingStrategy}>
              <div className="kol-adm-stavke">
                {k.proizvodi.map((st) => (
                  <StavkaRed
                    key={st.productId}
                    st={st}
                    p={byId.get(st.productId)}
                    kolekcija={k}
                    onChange={(patch) => setStavka(st.productId, patch)}
                    onRemove={() => set({ proizvodi: k.proizvodi.filter((x) => x.productId !== st.productId) })}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
        {k.proizvodi.length && f !== "aktivna" ? (
          <p className="adm-hint" style={{ color: "#b45309" }}>
            Linkovi za carousel rade tek kad je kolekcija objavljena (i u periodu početak–kraj).
          </p>
        ) : null}
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Dodaj proizvode</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          <input
            type="search"
            placeholder="Traži po nazivu…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ flex: "1 1 220px", padding: "9px 12px", border: "1px solid #d6d9de", borderRadius: 8 }}
          />
          <select
            value={kat}
            onChange={(e) => setKat(e.target.value)}
            style={{ padding: "9px 10px", border: "1px solid #d6d9de", borderRadius: 8 }}
            aria-label="Kategorija"
          >
            <option value="">Sve kategorije</option>
            {CATEGORY_KEYS.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <label className="adm-check">
            <input type="checkbox" checked={samoSnizeni} onChange={(e) => setSamoSnizeni(e.target.checked)} />
            Samo sniženi
          </label>
          <label className="adm-check">
            <input type="checkbox" checked={samoObjavljeni} onChange={(e) => setSamoObjavljeni(e.target.checked)} />
            Samo objavljeni
          </label>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <button
            type="button"
            className="adm-btn adm-btn-sm"
            disabled={!kandidati.length}
            onClick={() =>
              setOznaceni(sviOznaceni ? [] : [...new Set([...oznaceni, ...kandidati.map((p) => p.id)])])
            }
          >
            {sviOznaceni ? "ODZNAČI SVE" : kat ? `OZNAČI SVE IZ: ${katLabel(kat).toUpperCase()}` : "OZNAČI SVE PRIKAZANE"}
          </button>
          <button type="button" className="adm-btn adm-btn-sm adm-btn-primary" disabled={!oznaceni.length} onClick={dodajOznacene}>
            DODAJ OZNAČENE ({oznaceni.length})
          </button>
        </div>
        {kandidati.length === 0 ? (
          <p className="adm-hint">Nema proizvoda za ovaj filter (ili su već svi u kolekciji).</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th></th>
                  <th></th>
                  <th>Proizvod</th>
                  <th>Cijena</th>
                  <th>Zalihe</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {kandidati.map((p) => (
                  <tr
                    key={p.id}
                    className="adm-row-clickable"
                    onClick={() =>
                      setOznaceni((o) => (o.includes(p.id) ? o.filter((x) => x !== p.id) : [...o, p.id]))
                    }
                  >
                    <td>
                      <input type="checkbox" checked={oznaceni.includes(p.id)} readOnly aria-label={`Označi ${p.naziv}`} />
                    </td>
                    <td>
                      {p.slika ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={p.slika} alt="" className="adm-thumb" loading="lazy" />
                      ) : (
                        <span className="adm-thumb-empty" />
                      )}
                    </td>
                    <td>
                      <b>{p.naziv}</b>
                      <div className="adm-hint">{katLabel(p.kategorija)}</div>
                    </td>
                    <td>
                      {p.staraCijena && p.cijena !== null && p.staraCijena > p.cijena ? (
                        <s className="adm-hint">{km(p.staraCijena)}</s>
                      ) : null}{" "}
                      <b>{km(p.cijena)}</b>
                    </td>
                    <td>
                      <Zalihe p={p} />
                    </td>
                    <td>
                      <span className={`adm-badge ${p.objavljen ? "adm-badge-pub" : "adm-badge-draft"}`}>
                        {p.objavljen ? "Objavljen" : "Nacrt"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Izgled i SEO</div>
        <div className="adm-row">
          <MediaField
            label="Banner (opciono, desktop)"
            value={k.banner}
            onChange={(v) => set({ banner: v })}
            accept="image"
            hint="Široka slika, npr. 1200×400. Bez bannera stranica počinje odmah naslovom i proizvodima."
          />
          <MediaField
            label="Banner za mobitel (opciono)"
            value={k.bannerMobile}
            onChange={(v) => set({ bannerMobile: v })}
            accept="image"
            hint="Niža slika, npr. 800×400. Prazno = isti kao desktop."
          />
        </div>
        <div className="adm-row">
          <TextField label="SEO naslov (opciono)" value={k.seoNaslov} onChange={(v) => set({ seoNaslov: v })} hint="Prazno = javni naslov." />
          <MediaField
            label="Slika za dijeljenje (OG, opciono)"
            value={k.ogSlika}
            onChange={(v) => set({ ogSlika: v })}
            accept="image"
            hint="Prazno = banner ili slika prvog proizvoda."
          />
        </div>
        <TextArea label="SEO opis (opciono)" value={k.seoOpis} onChange={(v) => set({ seoOpis: v })} rows={2} hint="Prazno = kratki opis." />
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Česta pitanja (opciono)</div>
        <p className="adm-hint" style={{ marginTop: 0 }}>
          Prikazuje se ispod proizvoda samo ako dodaš bar jedno pitanje.
        </p>
        {k.faq.map((fq, i) => (
          <div className="adm-subcard" key={i}>
            <TextField
              label={`Pitanje ${i + 1}`}
              value={fq.pitanje}
              onChange={(v) => set({ faq: k.faq.map((x, j) => (j === i ? { ...x, pitanje: v } : x)) })}
            />
            <TextArea
              label="Odgovor"
              value={fq.odgovor}
              rows={2}
              onChange={(v) => set({ faq: k.faq.map((x, j) => (j === i ? { ...x, odgovor: v } : x)) })}
            />
            <button
              type="button"
              className="adm-btn adm-btn-sm adm-btn-danger"
              onClick={() => set({ faq: k.faq.filter((_, j) => j !== i) })}
            >
              UKLONI PITANJE
            </button>
          </div>
        ))}
        <button type="button" className="adm-btn adm-btn-sm" onClick={() => set({ faq: [...k.faq, { pitanje: "", odgovor: "" }] })}>
          + DODAJ PITANJE
        </button>
      </div>

      <div className="kol-adm-snimi">
        <button type="button" className="adm-btn adm-btn-primary" disabled={busy || !izmijenjeno} onClick={() => snimi()}>
          {izmijenjeno ? "SNIMI IZMJENE" : "SVE SNIMLJENO ✓"}
        </button>
      </div>
    </>
  );
}
