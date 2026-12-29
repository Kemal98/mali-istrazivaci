import type { Metadata } from "next";
import { notFound } from "next/navigation";
import KolekcijaStranica from "@/components/kolekcije/KolekcijaStranica";
import { getKolekcijaStranica } from "@/lib/kolekcije/repo";
import { faza, redoslijedZaCarousel } from "@/lib/kolekcije/types";

// Prodajna kolekcija za carousel reklame: odabrani proizvodi, zajednička
// korpa, jedna narudžba za sve. Admin je pravi u /admin/kolekcije.
// Stranica čita ?proizvod= (kartica iz carousela ide prva), pa se
// renderuje po zahtjevu — ali podaci su u kešu (getKolekcijaStranica).

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ proizvod?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await getKolekcijaStranica(slug);
  if (!s) return {};
  const k = s.kolekcija;
  const slika = k.ogSlika || k.banner || s.proizvodi[0]?.slika || "";
  return {
    title: `${k.seoNaslov || k.naslov} | Mali Istraživači`,
    description: k.seoOpis || k.opis || undefined,
    // ?proizvod= je samo redoslijed — svi linkovi su ista stranica
    alternates: { canonical: `/kolekcije/${k.slug}` },
    openGraph: {
      title: k.seoNaslov || k.naslov,
      description: k.seoOpis || k.opis || undefined,
      ...(slika ? { images: [slika] } : {}),
    },
  };
}

export default async function KolekcijaPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const s = await getKolekcijaStranica(slug);
  if (!s) notFound();
  const prvi = Array.isArray(sp.proizvod) ? sp.proizvod[0] : sp.proizvod;
  return (
    <KolekcijaStranica
      kolekcija={s.kolekcija}
      proizvodi={redoslijedZaCarousel(s.proizvodi, prvi)}
      postavke={s.postavke}
      faza={faza(s.kolekcija)}
    />
  );
}
