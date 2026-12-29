import { listProducts } from "@/lib/cms/repo";
import { listFeedProizvodi } from "@/lib/metaKatalog/repo";
import { LABELE, SITE_URL, provjeriStavku, uFeedStavku } from "@/lib/metaKatalog/feed";
import { capiConfigured } from "@/lib/meta/capi";
import MetaKatalogPanel from "@/components/admin/MetaKatalogPanel";

export const dynamic = "force-dynamic";

export default async function MetaKatalogPage() {
  const [svi, objavljeni] = await Promise.all([listProducts(), listFeedProizvodi()]);
  const redovi = objavljeni.map((p) => {
    const s = uFeedStavku(p);
    return {
      id: p.id,
      naziv: s.title,
      slika: s.image_link,
      cijena: s.price,
      akcija: s.sale_price,
      dostupno: s.availability === "in stock",
      ukljucen: p.postavke.ukljucen,
      imaCijenu: p.cijena !== null && p.cijena > 0,
      kategorija: s.custom_label_0,
      labele: [s.custom_label_1, s.custom_label_2, s.custom_label_3, s.custom_label_4].filter((x) => x.endsWith("1")),
      greske: provjeriStavku(p, s),
    };
  });
  // u feed stvarno ulaze: uključeni + s cijenom + sa slikom (isto pravilo kao /api/meta-feed)
  const uFeedu = redovi.filter((r) => r.ukljucen && r.imaCijenu && r.slika);

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Meta katalog</h1>
          <p>
            Feed za Meta Commerce Manager (Dynamic Product Ads / Advantage+ catalog ads). Ovdje se vidi
            šta sajt šalje u feed. Da li je Meta katalog stvarno povukla, vidi se samo u Commerce
            Manageru, jer sajt nema potvrdu od Meta-e.
          </p>
        </div>
      </div>

      <div className="adm-card">
        <div className="adm-card-title">Pregled</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
          {[
            ["Ukupno proizvoda", svi.length],
            ["Objavljenih", objavljeni.length],
            ["U feedu", uFeedu.length],
            ["Dostupnih u feedu", uFeedu.filter((r) => r.dostupno).length],
            ["Rasprodanih u feedu", uFeedu.filter((r) => !r.dostupno).length],
            ["Uključenih s upozorenjem", redovi.filter((r) => r.ukljucen && r.greske.length).length],
          ].map(([l, v]) => (
            <div key={String(l)} className="adm-subcard" style={{ textAlign: "center" }}>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{v}</div>
              <div className="adm-hint">{l}</div>
            </div>
          ))}
        </div>
        <p className="adm-hint" style={{ marginTop: 12 }}>
          Server-side Purchase (Conversions API):{" "}
          {capiConfigured() ? (
            <b>uključen (META_CAPI_TOKEN je postavljen)</b>
          ) : (
            <b>isključen, jer u Vercelu fali META_CAPI_TOKEN</b>
          )}
          . Pixel u browseru šalje ID proizvoda u svakom slučaju.
        </p>
      </div>

      <MetaKatalogPanel feedUrl={`${SITE_URL}/api/meta-feed`} redovi={redovi} />

      <div className="adm-card">
        <div className="adm-card-title">Šifre (custom labels) za Product Setove</div>
        <p className="adm-hint" style={{ marginBottom: 10 }}>
          Feed je javan, pa su interne oznake neutralne šifre. U Commerce Manageru → Product sets →
          filter npr. „Custom label 0 je bebe“ ili „Custom label 4 je m1“.
        </p>
        <table className="adm-table">
          <tbody>
            {Object.entries(LABELE).map(([k, v]) => (
              <tr key={k}>
                <td>
                  <code>{k}</code>
                </td>
                <td>{v.opis}</td>
                <td>
                  <code>{v.vrijednosti}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
