import {
  listAllProductNames,
  topProductLast7d,
  productAnalyticsFor,
} from "@/lib/orders/productAnalytics";
import { sarajevoDateOnly } from "@/lib/cms/datum";
import ProductAnalyticsClient from "@/components/admin/ProductAnalyticsClient";

export const dynamic = "force-dynamic";

/**
 * Posebna, laka stranica — SAMO "Analitika po proizvodu" (zahtjev
 * 08.12.2026: prebačeno sa Dashboarda, gdje je svaka promjena
 * proizvoda/perioda pokretala i sve ostale teške upite na toj stranici).
 * Zadani proizvod se bira automatski (najbolji po zaradi u zadnjih 7
 * dana) — admin ne mora ručno birati pri svakom otvaranju.
 */
export default async function AnalitikaPage() {
  const products = await listAllProductNames();
  const initialProduct = await topProductLast7d(products);
  const { series: initialSeries, totals: initialTotals } = await productAnalyticsFor(
    initialProduct,
    "7d"
  );

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Analitika po proizvodu</h1>
          <p>Kako se jedan proizvod prodaje kroz vrijeme — narudžbe, reklame i čista zarada.</p>
        </div>
      </div>

      <ProductAnalyticsClient
        products={products}
        initialProduct={initialProduct}
        initialPeriod="7d"
        initialSeries={initialSeries}
        initialTotals={initialTotals}
        today={sarajevoDateOnly()}
      />
    </>
  );
}
