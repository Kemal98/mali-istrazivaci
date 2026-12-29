import Link from "next/link";
import { notFound } from "next/navigation";
import { getKolekcija } from "@/lib/kolekcije/repo";
import { statistikaKolekcije } from "@/lib/kolekcije/statistika";
import { danasSarajevo } from "@/lib/kolekcije/types";

export const dynamic = "force-dynamic";

const PRESETI = [
  { key: "7", label: "7 dana" },
  { key: "30", label: "30 dana" },
  { key: "90", label: "90 dana" },
  { key: "sve", label: "Od kreiranja" },
];

const minusDana = (d: string, n: number) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - n);
  return t.toISOString().slice(0, 10);
};
const ok = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const km = (n: number) => `${n.toLocaleString("bs-BA", { maximumFractionDigits: 2 })} KM`;
const bsDatum = (d: string) => d.split("-").reverse().join(".") + ".";

export default async function KolekcijaStatistikaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string; od?: string; do?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const k = await getKolekcija(id);
  if (!k) notFound();

  const danas = danasSarajevo();
  const kreirano = danasSarajevo(new Date(k.kreirano));
  let od = ok(sp.od);
  let doDana = ok(sp.do);
  const period = od || doDana ? "" : sp.period ?? "30";
  if (!od && !doDana) {
    od = period === "sve" ? kreirano : minusDana(danas, Number(period) - 1 || 29);
    doDana = danas;
  }
  od ||= kreirano;
  doDana ||= danas;

  const s = await statistikaKolekcije(k.slug, k.naslov, od, doDana);
  const kpi: { l: string; v: string; hint?: string }[] = [
    { l: "Posjete", v: s.migracija ? String(s.posjete) : "—", hint: "jednom po sesiji" },
    { l: "Pregledi proizvoda", v: s.migracija ? String(s.pregledi) : "—" },
    { l: "Dodavanja u korpu", v: s.migracija ? String(s.dodavanja) : "—" },
    { l: "Započeti checkouti", v: s.migracija ? String(s.checkouti) : "—" },
    { l: "Zaprimljene narudžbe", v: String(s.narudzbe), hint: "bez otkazanih" },
    { l: "Isporučene narudžbe", v: String(s.isporucene) },
    { l: "Prodani artikli", v: String(s.artikli) },
    { l: "Prihod (zaprimljeno)", v: km(s.prihod), hint: "proizvodi, bez dostave" },
    { l: "Prihod (isporučeno)", v: km(s.prihodIsporuceno) },
    { l: "Prosječna narudžba", v: s.narudzbe ? km(s.aov) : "—" },
    { l: "Artikala po narudžbi", v: s.narudzbe ? String(s.artikalaPoNarudzbi) : "—" },
    { l: "Konverzija", v: s.konverzija === null ? "—" : `${s.konverzija}%`, hint: "narudžbe / posjete" },
  ];

  return (
    <>
      <div className="adm-head">
        <div>
          <Link href={`/admin/kolekcije/${k.id}`} className="adm-hint">
            ← {k.interniNaziv}
          </Link>
          <h1 style={{ marginTop: 4 }}>Statistika kolekcije</h1>
          <p>
            {bsDatum(od)} – {bsDatum(doDana)} · samo stvarni podaci iz narudžbi i posjeta
          </p>
        </div>
      </div>

      <div className="adm-card">
        <div className="adm-chips">
          {PRESETI.map((p) => (
            <Link key={p.key} href={`?period=${p.key}`} className="adm-chip" data-active={period === p.key}>
              {p.label}
            </Link>
          ))}
        </div>
        <form method="get" className="adm-filters" style={{ marginTop: 10 }}>
          <div className="adm-filter-group">
            <label htmlFor="st-od">Od</label>
            <input id="st-od" type="date" name="od" defaultValue={od} />
          </div>
          <div className="adm-filter-group">
            <label htmlFor="st-do">Do</label>
            <input id="st-do" type="date" name="do" defaultValue={doDana} />
          </div>
          <button type="submit" className="adm-btn adm-btn-sm">
            PRIKAŽI
          </button>
        </form>
      </div>

      {!s.migracija ? (
        <div className="adm-note adm-note-err">
          Brojanje posjeta, pregleda i dodavanja u korpu još nije uključeno — treba jednom pokrenuti migraciju{" "}
          <code>src/lib/kolekcije/kolekcije.sql</code> u Supabase SQL Editoru. Narudžbe i prihod ispod su tačni (prepoznaju se
          po napomeni narudžbe).
        </div>
      ) : null}

      <div className="adm-kpi-grid" style={{ marginBottom: 16 }}>
        {kpi.map((x) => (
          <div className="adm-kpi" key={x.l}>
            <span>{x.l}</span>
            <b>{x.v}</b>
            {x.hint ? <small>{x.hint}</small> : null}
          </div>
        ))}
      </div>

      {s.otkazane || s.vracene ? (
        <p className="adm-hint">
          Otkazano: {s.otkazane} · Vraćeno: {s.vracene}
        </p>
      ) : null}

      <div className="adm-card">
        <div className="adm-card-title">Najprodavaniji proizvodi u kolekciji</div>
        {s.topProizvodi.length === 0 ? (
          <p className="adm-hint">Još nema narudžbi u ovom periodu.</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Proizvod</th>
                  <th>Komada</th>
                  <th>Prihod</th>
                </tr>
              </thead>
              <tbody>
                {s.topProizvodi.map((t) => (
                  <tr key={t.naziv}>
                    <td>{t.naziv}</td>
                    <td>{t.kolicina}</td>
                    <td>{km(t.prihod)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
