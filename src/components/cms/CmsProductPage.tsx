import { DawnQtyProvider } from "@/components/DawnQtyContext";
import { BookCheckoutModalProvider } from "@/components/BookCheckoutModalContext";
import { BundleProvider } from "@/components/BundleContext";
import { VariantProvider } from "@/components/VariantContext";
import DawnHeader from "@/components/DawnHeader";
import DawnFooter from "@/components/DawnFooter";
import BookContact from "@/components/BookContact";
import BookStickyBar from "@/components/BookStickyBar";
import CmsHero from "./CmsHero";
import { CmsBlocks, IntroDescription, splitIntroSections } from "./CmsBlocks";
import CmsCheckout from "./CmsCheckout";
import CmsPixel from "./CmsPixel";
import type { Block, Hero, ProductBundle, ResolvedUpsell, Review, SocialProofPozicija } from "@/lib/cms/types";
import { getSettings } from "@/lib/cms/repo";
import type { AkcijaProizvod } from "@/lib/akcije/types";
import { KorpaProvider, KorpaProizvodProvider } from "@/components/korpa/KorpaContext";
import { DodanoPoruka, KorpaBar, KorpaModal, KorpaNazad } from "@/components/korpa/KorpaUi";

// Renderer stranice proizvoda: uzme HERO + NIZ SEKCIJA i prođe kroz njih
// po redoslijedu. Nema hardkodirane stranice po proizvodu.
export default async function CmsProductPage({
  naziv,
  hero,
  sections,
  reviews,
  cijena,
  staraCijena,
  badge,
  productId,
  paketiAktivni = false,
  paketi = [],
  upsell = null,
  socialProofAktivno = false,
  socialProofPozicija = "iznad_cijene",
  preview = false,
  korpa = null,
}: {
  naziv: string;
  hero: Hero;
  sections: Block[];
  reviews: Review[];
  cijena: number | null;
  staraCijena: number | null;
  badge: string;
  /** Veže narudžbu za konkretan CMS proizvod u bazi narudžbi. */
  productId?: string | null;
  /** Paketna ponuda — kad je isključena ili lista prazna, stranica se ponaša potpuno kao do sad. */
  paketiAktivni?: boolean;
  paketi?: ProductBundle[];
  /** Cross-sell checkbox u checkoutu — null = stranica se ponaša potpuno kao do sad. */
  upsell?: ResolvedUpsell | null;
  /** Traka sa recenzijama — kad je isključena, traka se ne prikazuje. */
  socialProofAktivno?: boolean;
  /** Gdje se traka prikazuje — vidi SocialProofPozicija. */
  socialProofPozicija?: SocialProofPozicija;
  preview?: boolean;
  /**
   * Stranica otvorena IZ AKCIJE (/akcija/<slug>/<proizvod>): sve isto, samo
   * "PORUČI SADA" postaje "DODAJ U KORPU", cijena je akcijska (ako je
   * upisana), a umjesto checkouta za jedan proizvod je korpa. null = obična
   * stranica proizvoda, potpuno kao do sad.
   */
  korpa?: { akcijaSlug: string; akcijaNaslov: string; proizvod: AkcijaProizvod } | null;
}) {
  if (korpa) {
    cijena = korpa.proizvod.cijena;
    staraCijena = korpa.proizvod.staraCijena;
    paketiAktivni = false;
    upsell = null;
  }
  const { lead, rest } = splitIntroSections(sections);
  const settings = hero.prikaziPovjerenje ? await getSettings() : null;
  const povjerenje = settings
    ? [settings.dostavaTekst, settings.placanjeTekst, settings.garancijaTekst].filter(Boolean)
    : [];
  const aktivniPaketi = paketiAktivni ? paketi : [];
  const pocetniPaket =
    aktivniPaketi.find((p) => p.istaknut) ?? aktivniPaketi[0] ?? null;
  const socialProofReviews = socialProofAktivno
    ? reviews.filter((r) => r.featuredProductPage)
    : [];
  const page = (
    <div className="dawn-page">
      <DawnQtyProvider>
        <BookCheckoutModalProvider>
          <BundleProvider initial={pocetniPaket}>
          <VariantProvider>
            <DawnHeader />
            {korpa ? <KorpaNazad /> : null}
            <div className="dawn-intro">
              <div className="dawn-intro-media">
                <CmsHero
                  hero={hero}
                  cijena={cijena}
                  staraCijena={staraCijena}
                  badge={badge}
                  povjerenje={povjerenje}
                  paketi={aktivniPaketi}
                  socialProofReviews={socialProofReviews}
                  socialProofPozicija={socialProofPozicija}
                />
              </div>
              <IntroDescription blocks={lead} />
            </div>
            <CmsBlocks sections={rest} reviews={reviews} />
            <BookContact />
            {korpa ? (
              <>
                <KorpaModal />
                <DodanoPoruka naProizvodu />
              </>
            ) : cijena !== null ? (
              <CmsCheckout
                naziv={naziv}
                cijena={cijena}
                staraCijena={staraCijena}
                slika={hero.slika}
                podnaslov={hero.naslovLinija2}
                productId={productId}
                paketi={aktivniPaketi}
                upsell={upsell}
                varijante={hero.varijante ?? []}
                trazitiGodine={Boolean(hero.trazitiGodineDjeteta)}
              />
            ) : null}
            <DawnFooter />
            {korpa ? (
              <KorpaBar proizvod={korpa.proizvod} />
            ) : (
              <BookStickyBar text={hero.stickyCtaTekst || undefined} />
            )}
            {!preview ? <CmsPixel naziv={naziv} vrijednost={cijena} /> : null}
          </VariantProvider>
          </BundleProvider>
        </BookCheckoutModalProvider>
      </DawnQtyProvider>
    </div>
  );
  if (!korpa) return page;
  return (
    <KorpaProvider akcijaSlug={korpa.akcijaSlug} akcijaNaslov={korpa.akcijaNaslov}>
      <KorpaProizvodProvider proizvod={korpa.proizvod}>{page}</KorpaProizvodProvider>
    </KorpaProvider>
  );
}
