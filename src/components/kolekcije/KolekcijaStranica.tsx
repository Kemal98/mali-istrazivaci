import Link from "next/link";
import { BookCheckoutModalProvider } from "@/components/BookCheckoutModalContext";
import DawnHeader from "@/components/DawnHeader";
import DawnFooter from "@/components/DawnFooter";
import BookContact from "@/components/BookContact";
import { KorpaProvider } from "@/components/korpa/KorpaContext";
import { DodanoPoruka, KorpaBar, KorpaModal } from "@/components/korpa/KorpaUi";
import { getSettings } from "@/lib/cms/repo";
import { pregledAdresa } from "@/components/kolekcije/PregledTraka";
import { DOSTAVA, type Faza, type Kolekcija, type KolekcijaProizvod, type KorpaPostavke } from "@/lib/kolekcije/types";
import KolekcijaGrid from "./KolekcijaGrid";
import KolekcijaBiljeg from "./KolekcijaBiljeg";

const datumBs = (d: string) => {
  const [y, m, dan] = d.split("-");
  return `${Number(dan)}.${Number(m)}.${y}.`;
};

/**
 * Javna stranica kolekcije (i admin pregled nacrta — `preview`).
 * Redoslijed: header (logo + korpa) → naslov → banner → dostava/plaćanje
 * → proizvodi → povjerenje → FAQ → footer. Sve iz stvarnih podataka.
 */
export default async function KolekcijaStranica({
  kolekcija: k,
  proizvodi,
  postavke,
  faza,
  preview = false,
}: {
  kolekcija: Kolekcija;
  proizvodi: KolekcijaProizvod[];
  postavke: KorpaPostavke;
  faza: Faza;
  preview?: boolean;
}) {
  const settings = await getSettings();
  const povjerenje = [settings.dostavaTekst, settings.placanjeTekst, settings.garancijaTekst].filter(Boolean);
  const prima = faza === "aktivna" || preview;
  const preporuke = proizvodi.filter((p) => !p.rasprodano).slice(0, 12);

  return (
    <div className="dawn-page kol-page">
      <KorpaProvider
        kolekcija={{ slug: k.slug, naslov: k.naslov }}
        postavke={postavke}
        preporuke={preporuke}
        preview={preview}
        adresa={preview ? pregledAdresa(k.id) : undefined}
      >
        <BookCheckoutModalProvider>
          <DawnHeader />
          <section className="kol-hero">
            <h1>{k.naslov}</h1>
            {k.opis ? <p className="kol-hero-opis">{k.opis}</p> : null}
            {k.promoPoruka ? <p className="kol-promo">{k.promoPoruka}</p> : null}
          </section>

          {k.banner || k.bannerMobile ? (
            <div className="kol-banner">
              <picture>
                {k.bannerMobile && k.banner ? <source media="(max-width: 699px)" srcSet={k.bannerMobile} /> : null}
                <img src={k.banner || k.bannerMobile} alt="" width={1200} height={400} fetchPriority="high" />
              </picture>
            </div>
          ) : null}

          <div className="kol-info">
            <span>🚚 Dostava {DOSTAVA} KM jednom za cijelu narudžbu</span>
            <span>💵 Plaćanje pouzećem</span>
            {postavke.besplatnaDostava && postavke.pragBesplatne > 0 ? (
              <span>🎁 Besplatna dostava od {postavke.pragBesplatne} KM</span>
            ) : null}
          </div>

          {!prima ? (
            <div className="kol-faza">
              {faza === "uskoro" && k.pocetak ? (
                <p>Ova ponuda počinje {datumBs(k.pocetak)} — vrati se tada!</p>
              ) : (
                <p>Ova ponuda je završena.</p>
              )}
              <Link href="/" className="dawn-btn-black">
                Pogledaj ostale proizvode
              </Link>
            </div>
          ) : (
            <section className="kol-lista">
              <KolekcijaGrid proizvodi={proizvodi} />
            </section>
          )}

          {povjerenje.length ? (
            <ul className="kol-povjerenje">
              {povjerenje.map((t) => (
                <li key={t}>✓ {t}</li>
              ))}
            </ul>
          ) : null}

          {k.faq.length ? (
            <section className="kol-faq">
              <h2>Česta pitanja</h2>
              {k.faq.map((f) => (
                <details key={f.pitanje}>
                  <summary>{f.pitanje}</summary>
                  <p>{f.odgovor}</p>
                </details>
              ))}
            </section>
          ) : null}

          <BookContact />
          <DawnFooter />
          {prima ? (
            <>
              <KorpaModal naListi />
              <DodanoPoruka />
              <KorpaBar />
              <KolekcijaBiljeg dogadjaj="posjeta" />
            </>
          ) : null}
        </BookCheckoutModalProvider>
      </KorpaProvider>
    </div>
  );
}
