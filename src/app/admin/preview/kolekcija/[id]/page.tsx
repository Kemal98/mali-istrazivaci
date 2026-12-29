import { notFound } from "next/navigation";
import KolekcijaStranica from "@/components/kolekcije/KolekcijaStranica";
import PregledTraka from "@/components/kolekcije/PregledTraka";
import { getKolekcija, getKorpaPostavke, kolekcijaProizvodi } from "@/lib/kolekcije/repo";
import { faza } from "@/lib/kolekcije/types";

// Pregled kolekcije (i nacrta) tačno kako će izgledati — bez pixela,
// bez statistike, bez diranja prave korpe, narudžba se ne šalje.
export const dynamic = "force-dynamic";

export default async function KolekcijaPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await getKolekcija(id);
  if (!k) notFound();
  const [proizvodi, postavke] = await Promise.all([kolekcijaProizvodi(k), getKorpaPostavke()]);
  const f = faza(k);
  return (
    <>
      <PregledTraka id={k.id} faza={f} />
      <KolekcijaStranica kolekcija={k} proizvodi={proizvodi} postavke={postavke} faza={f} preview />
    </>
  );
}
