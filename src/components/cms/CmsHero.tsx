import BookOrderTrigger from "@/components/BookOrderTrigger";
import HeroGallery from "./HeroGallery";
import PaketiPicker from "./PaketiPicker";
import VariantPicker from "./VariantPicker";
import RichText from "./RichText";
import SocialProofCard from "./SocialProofCard";
import type { Hero, ProductBundle, Review, SocialProofPozicija } from "@/lib/cms/types";
import { ocjene } from "@/lib/cms/plural";

/**
 * Jedna od `hero.oskudicaPoruke` — ista poruka za SVE posjetioce u istom
 * dvosatnom bloku (ne nasumično po posjeti), da se ne čini da je
 * izmišljena na licu mjesta. Mijenja se sama svaka 2 sata.
 */
function currentOskudicaPoruka(poruke: string[] | undefined): string | null {
  if (!poruke || !poruke.length) return null;
  const DVA_SATA_MS = 2 * 60 * 60 * 1000;
  const idx = Math.floor(Date.now() / DVA_SATA_MS) % poruke.length;
  return poruke[idx];
}

// Hero za CMS proizvode. Identične .dawn-* klase kao postojeće hero
// sekcije (BlingerHero/RattleHero), pa je vizuelni identitet isti.
export default function CmsHero({
  hero,
  cijena,
  staraCijena,
  badge,
  povjerenje = [],
  paketi = [],
  socialProofReviews = [],
  socialProofPozicija = "iznad_cijene",
}: {
  povjerenje?: string[];
  hero: Hero;
  cijena: number | null;
  staraCijena: number | null;
  badge: string;
  /** Paketna ponuda — kad ima stavki, PRIKAZUJE SE UMJESTO obične cijene. */
  paketi?: ProductBundle[];
  /** Ručno istaknute recenzije za traku sa recenzijama — prazno = traka se ne prikazuje. */
  socialProofReviews?: Review[];
  /** Gdje se traka prikazuje — vidi SocialProofPozicija. */
  socialProofPozicija?: SocialProofPozicija;
}) {
  const oskudicaPoruka = currentOskudicaPoruka(hero.oskudicaPoruke);
  return (
    <section className="dawn-product" id="top">
      <div className="dawn-col">
        {hero.slika ? (
          <HeroGallery
            main={hero.slika}
            mainAlt={hero.alt || hero.naslovLinija1}
            extra={hero.galerija ?? []}
          />
        ) : null}

        <h1 className="dawn-h1 dawn-h1-lg">
          <RichText text={hero.naslovLinija1} />
          {hero.naslovLinija2 ? (
            <>
              <br />
              <RichText text={hero.naslovLinija2} />
            </>
          ) : null}
        </h1>

        {socialProofPozicija === "ispod_naslova" ? (
          <SocialProofCard reviews={socialProofReviews} />
        ) : null}

        {/* Bez teksta iznad -> jednoredni .dawn-rating (identično kao na
            ručno pisanim stranicama). Sa tekstom -> dvoredni "stack". */}
        {hero.prikaziRating ? (
          hero.ratingTekst ? (
            <a href="#recenzije" className="dawn-rating dawn-rating-stack">
              <span className="dawn-rating-cta">
                <strong>{hero.ratingTekst}</strong>
              </span>
              <span className="dawn-rating-sub">
                <span className="dawn-stars" aria-hidden="true">
                  ♥♥♥♥♥
                </span>
                {hero.ratingVrijednost} ({hero.ratingBrojOcjena}{" "}
                {ocjene(Number(hero.ratingBrojOcjena) || 0)})
              </span>
            </a>
          ) : (
            <a href="#recenzije" className="dawn-rating">
              <span className="dawn-stars" aria-hidden="true">
                ♥♥♥♥♥
              </span>
              {hero.ratingVrijednost} ({hero.ratingBrojOcjena}{" "}
              {ocjene(Number(hero.ratingBrojOcjena) || 0)})
            </a>
          )
        ) : null}

        {socialProofPozicija === "iznad_cijene" ? (
          <SocialProofCard reviews={socialProofReviews} />
        ) : null}

        {paketi.length > 0 ? (
          <PaketiPicker paketi={paketi} />
        ) : hero.prikaziCijenu && cijena !== null ? (
          <div className="dawn-price-row">
            {staraCijena !== null ? (
              <span className="dawn-price-old">{staraCijena} KM</span>
            ) : null}
            <span className="dawn-price-new">{cijena} KM</span>
            {hero.prikaziBadge && badge ? (
              <span className="dawn-badge-sale">{badge}</span>
            ) : null}
            {hero.prikaziUstedu && staraCijena !== null && staraCijena > cijena ? (
              <span className="dawn-badge-ustedu">
                Ušteda {Math.round(staraCijena - cijena)} KM
              </span>
            ) : null}
          </div>
        ) : null}

        {hero.varijante && hero.varijante.length > 1 ? (
          <VariantPicker varijante={hero.varijante} />
        ) : null}

        {oskudicaPoruka ? <p className="dawn-oskudica">⚡ {oskudicaPoruka}</p> : null}

        <BookOrderTrigger className="dawn-btn-black dawn-btn-pulse">
          {hero.ctaTekst || "PORUČI SADA"}
        </BookOrderTrigger>

        {povjerenje.length ? (
          <ul className="cms-povjerenje">
            {povjerenje.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        ) : null}

        {hero.prikaziCtaPodtekst && hero.ctaPodtekst ? (
          <p className="dawn-pay-line dawn-pay-line-below">{hero.ctaPodtekst}</p>
        ) : null}
      </div>
    </section>
  );
}
