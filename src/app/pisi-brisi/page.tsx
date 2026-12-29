import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DawnQtyProvider } from "@/components/DawnQtyContext";
import { BookCheckoutModalProvider } from "@/components/BookCheckoutModalContext";
import { BundleProvider } from "@/components/BundleContext";
import { VariantProvider } from "@/components/VariantContext";
import DawnHeader from "@/components/DawnHeader";
import DawnFooter from "@/components/DawnFooter";
import BookContact from "@/components/BookContact";
import BookStickyBar from "@/components/BookStickyBar";
import CmsHero from "@/components/cms/CmsHero";
import CmsCheckout from "@/components/cms/CmsCheckout";
import CmsPixel from "@/components/cms/CmsPixel";
import FruitNumberGame from "@/components/cms/FruitNumberGame";
import { CmsBlocks, IntroDescription, splitIntroSections } from "@/components/cms/CmsBlocks";
import { getPublishedBySlug, listPublishedReviews, getSettings } from "@/lib/cms/repo";

/**
 * Ručno sastavljena stranica (ne generički [slug]/page.tsx) SAMO zbog
 * stvarne igrice "spoji voće s brojem" (FruitNumberGame) — generički CMS
 * sekcije ne podržavaju interaktivne igre, samo tekst/sliku/video/listu.
 * Sve ostalo (hero/cijena/tekst/slike/paketi) dolazi iz baze kao i kod
 * svakog drugog proizvoda — admin uređuje kroz /admin/products.
 *
 * Mjesto igrice: sekcija obilježena sa uloga="igra_mjesto" (postavljeno pri
 * uvozu, vidi scripts/jednokratni uvoz) — sve DO te sekcije (uključujući
 * nju) ide prije igrice, ostatak poslije. Ako admin tu sekciju obriše,
 * igrica se jednostavno prikaže na kraju (vidi dolje).
 */
export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const p = await getPublishedBySlug("pisi-brisi");
  if (!p) return {};
  const d = p.publishedData;
  const seo = d?.seo ?? {};
  const title = seo.title || `${d?.naziv ?? p.naziv} | Mali Istraživači`;
  const description = seo.description || "";
  return {
    title,
    description,
    alternates: seo.canonical ? { canonical: seo.canonical } : undefined,
    openGraph: {
      title: seo.ogTitle || title,
      description: seo.ogDescription || description,
      images: seo.ogImage ? [seo.ogImage] : p.publishedHero?.slika ? [p.publishedHero.slika] : undefined,
    },
  };
}

export default async function PisiBrisiPage() {
  const p = await getPublishedBySlug("pisi-brisi");
  if (!p || !p.publishedHero || !p.publishedSections) notFound();

  const d = p.publishedData;
  const naziv = d?.naziv ?? p.naziv;
  const hero = p.publishedHero;
  const cijena = d?.cijena ?? p.cijena;
  const staraCijena = d?.staraCijena ?? p.staraCijena;
  const badge = d?.badge ?? p.badge;
  const reviews = await listPublishedReviews(p.id);
  const { lead, rest } = splitIntroSections(p.publishedSections);

  const gameIdx = rest.findIndex((b) => b.uloga === "igra_mjesto");
  const pre = gameIdx === -1 ? rest : rest.slice(0, gameIdx + 1);
  const post = gameIdx === -1 ? [] : rest.slice(gameIdx + 1);

  const settings = hero.prikaziPovjerenje ? await getSettings() : null;
  const povjerenje = settings
    ? [settings.dostavaTekst, settings.placanjeTekst, settings.garancijaTekst].filter(Boolean)
    : [];
  const aktivniPaketi = p.publishedPaketiAktivni ? p.publishedPaketi ?? [] : [];
  const pocetniPaket = aktivniPaketi.find((b) => b.istaknut) ?? aktivniPaketi[0] ?? null;

  return (
    <div className="dawn-page">
      <DawnQtyProvider>
        <BookCheckoutModalProvider>
          <BundleProvider initial={pocetniPaket}>
          <VariantProvider>
            <DawnHeader />
            <div className="dawn-intro">
              <div className="dawn-intro-media">
                <CmsHero
                  hero={hero}
                  cijena={cijena}
                  staraCijena={staraCijena}
                  badge={badge}
                  povjerenje={povjerenje}
                  paketi={aktivniPaketi}
                />
              </div>
              <IntroDescription blocks={lead} />
            </div>
            <CmsBlocks sections={pre} reviews={reviews} />
            <FruitNumberGame />
            <CmsBlocks sections={post} reviews={reviews} />
            <BookContact />
            {cijena !== null ? (
              <CmsCheckout
                naziv={naziv}
                cijena={cijena}
                staraCijena={staraCijena}
                slika={hero.slika}
                podnaslov={hero.naslovLinija2}
                productId={p.id}
                paketi={aktivniPaketi}
                varijante={hero.varijante ?? []}
                trazitiGodine={Boolean(hero.trazitiGodineDjeteta)}
              />
            ) : null}
            <DawnFooter />
            <BookStickyBar text={hero.stickyCtaTekst || undefined} />
            <CmsPixel naziv={naziv} vrijednost={cijena} productId={p.id} />
          </VariantProvider>
          </BundleProvider>
        </BookCheckoutModalProvider>
      </DawnQtyProvider>
    </div>
  );
}
