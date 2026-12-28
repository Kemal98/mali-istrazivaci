import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookCheckoutModalProvider } from "@/components/BookCheckoutModalContext";
import DawnHeader from "@/components/DawnHeader";
import DawnFooter from "@/components/DawnFooter";
import BookContact from "@/components/BookContact";
import { KorpaProvider } from "@/components/korpa/KorpaContext";
import { DodajDugme, DodanoPoruka, KorpaBar, KorpaModal } from "@/components/korpa/KorpaUi";
import { getAktivnaAkcija, listAkcijaProizvodi } from "@/lib/akcije/repo";
import { DOSTAVA_KORPA } from "@/lib/akcije/types";

// Akcijska stranica za carousel reklame: samo proizvodi jedne kategorije,
// dodavanje u korpu, jedna narudžba za sve. Admin je pravi u /admin/akcije.
// Keš kao i stranice proizvoda; snimanje u adminu ga odmah osvježi.
export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const a = await getAktivnaAkcija(slug);
  if (!a) return {};
  return {
    title: `${a.naslov} | Mali Istraživači`,
    description: a.podnaslov || undefined,
  };
}

export default async function AkcijaPage({ params }: Props) {
  const { slug } = await params;
  const akcija = await getAktivnaAkcija(slug);
  if (!akcija) notFound();
  const proizvodi = await listAkcijaProizvodi(akcija);

  return (
    <div className="dawn-page">
      <KorpaProvider akcijaSlug={akcija.slug} akcijaNaslov={akcija.naslov}>
        <BookCheckoutModalProvider>
          <DawnHeader />
          <section className="akcija-hero">
            <div className="dawn-col">
              <h1>{akcija.naslov}</h1>
              {akcija.podnaslov ? <p>{akcija.podnaslov}</p> : null}
              <p className="akcija-hero-note">
                Dodaj više proizvoda u korpu, dostava je {DOSTAVA_KORPA} KM jednom za sve · plaćaš pri preuzimanju
              </p>
            </div>
          </section>

          <section className="akcija-lista">
            {proizvodi.length ? (
              <div className="akcija-grid">
                {proizvodi.map((p) => {
                  const href = `/akcija/${akcija.slug}/${p.slug}`;
                  const popust =
                    p.staraCijena && p.staraCijena > p.cijena
                      ? Math.round((1 - p.cijena / p.staraCijena) * 100)
                      : 0;
                  return (
                    <article key={p.id} className={`akcija-kartica${p.rasprodano ? " is-rasprodano" : ""}`}>
                      <Link href={href} className="akcija-kartica-img">
                        {p.slika ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={p.slika} alt={p.naziv} loading="lazy" />
                        ) : null}
                        {popust > 0 ? <span className="akcija-popust">−{popust}%</span> : null}
                      </Link>
                      <div className="akcija-kartica-body">
                        <Link href={href} className="akcija-kartica-naziv">
                          {p.naziv}
                        </Link>
                        <div className="akcija-cijene">
                          {p.staraCijena && p.staraCijena > p.cijena ? (
                            <span className="akcija-stara">{p.staraCijena} KM</span>
                          ) : null}
                          <span className="akcija-nova">{p.cijena} KM</span>
                        </div>
                        <DodajDugme proizvod={p} />
                        <Link href={href} className="akcija-pogledaj">
                          Pogledaj proizvod
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="dawn-col">Trenutno nema proizvoda u ovoj akciji.</p>
            )}
          </section>

          <BookContact />
          <DawnFooter />
          <KorpaModal />
          <DodanoPoruka />
          <KorpaBar />
        </BookCheckoutModalProvider>
      </KorpaProvider>
    </div>
  );
}
