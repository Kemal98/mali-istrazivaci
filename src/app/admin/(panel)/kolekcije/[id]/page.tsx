import { notFound } from "next/navigation";
import KolekcijaEditor from "@/components/admin/KolekcijaEditor";
import { adminProizvodi, getKolekcija } from "@/lib/kolekcije/repo";

export const dynamic = "force-dynamic";

export default async function KolekcijaEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [k, proizvodi] = await Promise.all([getKolekcija(id), adminProizvodi()]);
  if (!k) notFound();
  return <KolekcijaEditor initial={k} proizvodi={proizvodi} />;
}
