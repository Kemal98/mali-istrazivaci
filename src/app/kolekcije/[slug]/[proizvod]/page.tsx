import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CmsProductPage from "@/components/cms/CmsProductPage";
import { getPublishedBySlug, listPublishedReviews } from "@/lib/cms/repo";
import { getKolekcijaStranica } from "@/lib/kolekcije/repo";
import { faza } from "@/lib/kolekcije/types";

// Puna stranica proizvoda otvorena IZ KOLEKCIJE — ista kao /<slug>, samo
// dugmad dodaju u zajedničku korpu i kupac se vraća na kolekciju. Obična
// stranica proizvoda (/<slug>, reklame s impulsivnom kupovinom) ostaje
// netaknuta, i njen URL se ne mijenja.
export const revalidate = 300;

type Props = { params: Promise<{ slug: string; proizvod: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { proizvod } = await params;
  const p = await getPublishedBySlug(proizvod);
  if (!p) return {};
  return {
    title: `${p.publishedData?.naziv ?? p.naziv} | Mali Istraživači`,
    // isti sadržaj kao /<slug> — Google treba indeksirati originalnu stranicu
    alternates: { canonical: `/${p.slug}` },
  };
}

export default async function KolekcijaProizvodPage({ params }: Props) {
  const { slug, proizvod } = await params;
  const [s, p] = await Promise.all([getKolekcijaStranica(slug), getPublishedBySlug(proizvod)]);
  const kp = s?.proizvodi.find((x) => x.slug === proizvod);
  if (!s || !p || !kp || faza(s.kolekcija) !== "aktivna" || !p.publishedHero || !p.publishedSections || !p.publishedData)
    notFound();

  const d = p.publishedData;
  const reviews = await listPublishedReviews(p.id);

  return (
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
      korpa={{
        kolekcija: { slug: s.kolekcija.slug, naslov: s.kolekcija.naslov },
        postavke: s.postavke,
        preporuke: s.proizvodi.filter((x) => x.id !== kp.id && !x.rasprodano).slice(0, 12),
        proizvod: kp,
      }}
    />
  );
}
