import KolekcijeLista from "@/components/admin/KolekcijeLista";
import { adminProizvodi, getKorpaPostavke, listKolekcije } from "@/lib/kolekcije/repo";

export const dynamic = "force-dynamic";

export default async function KolekcijePage() {
  const [kolekcije, postavke, proizvodi] = await Promise.all([listKolekcije(), getKorpaPostavke(), adminProizvodi()]);
  const objavljeni = new Set(proizvodi.filter((p) => p.objavljen).map((p) => p.id));
  const brojProizvoda = Object.fromEntries(
    kolekcije.map((k) => [k.id, k.proizvodi.filter((s) => objavljeni.has(s.productId)).length])
  );
  return <KolekcijeLista initial={kolekcije} postavke={postavke} brojProizvoda={brojProizvoda} />;
}
