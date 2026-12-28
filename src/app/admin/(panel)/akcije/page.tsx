import { listAkcije, listObjavljeniPoKategoriji } from "@/lib/akcije/repo";
import AkcijeEditor from "@/components/admin/AkcijeEditor";

export const dynamic = "force-dynamic";

export default async function AkcijePage() {
  const [akcije, proizvodi] = await Promise.all([listAkcije(), listObjavljeniPoKategoriji()]);
  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Akcijske stranice</h1>
          <p>
            Posebne stranice za carousel reklame: kupac vidi samo proizvode iz jedne
            kategorije, dodaje ih u korpu i naručuje sve odjednom. Obične stranice
            proizvoda ostaju kakve jesu.
          </p>
        </div>
      </div>
      <AkcijeEditor initial={akcije} proizvodi={proizvodi} />
    </>
  );
}
