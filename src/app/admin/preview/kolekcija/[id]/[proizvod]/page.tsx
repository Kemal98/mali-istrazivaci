import { notFound } from "next/navigation";
import CmsProductPage from "@/components/cms/CmsProductPage";
import PregledTraka, { pregledAdresa } from "@/components/kolekcije/PregledTraka";
import { getPublishedBySlug, listPublishedReviews } from "@/lib/cms/repo";
import { getKolekcija, getKorpaPostavke, kolekcijaProizvodi } from "@/lib/kolekcije/repo";
import { faza } from "@/lib/kolekcije/types";

// Puna stranica proizvoda otvorena iz ADMIN PREGLEDA kolekcije — radi i za
// nacrt (javni /kolekcije/<slug>/<proizvod> nacrt ne prikazuje). Kao i
// pregled kolekcije: bez pixela, bez statistike, prava korpa netaknuta.
export const dynamic = "force-dynamic";

export default async function KolekcijaProizvodPreviewPage({
  params,
}: {
  params: Promise<{ id: string; proizvod: string }>;
}) {
  const { id, proizvod } = await params;
  const [k, p, postavke] = await Promise.all([getKolekcija(id), getPublishedBySlug(proizvod), getKorpaPostavke()]);
  if (!k || !p || !p.publishedHero || !p.publishedSections || !p.publishedData) notFound();
  const proizvodi = await kolekcijaProizvodi(k);
  const kp = proizvodi.find((x) => x.slug === proizvod);
  if (!kp) notFound();

  const d = p.publishedData;
  const reviews = await listPublishedReviews(p.id);

  return (
    <>
      <PregledTraka id={k.id} faza={faza(k)} proizvod={kp.naziv} />
      <CmsProductPage
        naziv={d.naziv ?? p.naziv}
        hero={p.publishedHero}
        sections={p.publishedSections}
        reviews={reviews}
        cijena={d.cijena}
        staraCijena={d.staraCijena}
        badge={d.badge ?? p.badge}
        productId={p.id}
        socialProofAktivno={p.publishedSocialProofAktivno}
        socialProofPozicija={p.publishedSocialProofPozicija}
        preview
        korpa={{
          kolekcija: { slug: k.slug, naslov: k.naslov },
          adresa: pregledAdresa(k.id),
          postavke,
          preporuke: proizvodi.filter((x) => x.id !== kp.id && !x.rasprodano).slice(0, 12),
          proizvod: kp,
        }}
      />
    </>
  );
}
