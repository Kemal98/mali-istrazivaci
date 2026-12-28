import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CmsProductPage from "@/components/cms/CmsProductPage";
import { getPublishedBySlug, listPublishedReviews } from "@/lib/cms/repo";
import { getAktivnaAkcija, uAkcijskiProizvod } from "@/lib/akcije/repo";

// Puna stranica proizvoda otvorena IZ AKCIJE — ista kao /<slug>, samo
// dugmad dodaju u korpu i kupac se vraća na listu akcije. Obična stranica
// proizvoda (/<slug>, za reklame s impulsivnom kupovinom) ostaje netaknuta.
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

export default async function AkcijaProizvodPage({ params }: Props) {
  const { slug, proizvod } = await params;
  const [akcija, p] = await Promise.all([getAktivnaAkcija(slug), getPublishedBySlug(proizvod)]);
  if (
    !akcija ||
    !p ||
    !p.publishedHero ||
    !p.publishedSections ||
    !p.publishedData ||
    p.publishedData.cijena === null ||
    p.shopKategorija !== akcija.kategorija
  )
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
        akcijaSlug: akcija.slug,
        akcijaNaslov: akcija.naslov,
        proizvod: uAkcijskiProizvod(akcija, p),
      }}
    />
  );
}
