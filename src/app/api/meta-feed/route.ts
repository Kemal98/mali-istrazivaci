import { listFeedProizvodi } from "@/lib/metaKatalog/repo";
import { renderFeedXml, uFeedStavku } from "@/lib/metaKatalog/feed";

/**
 * JAVNI Meta Product Feed (RSS 2.0 + Google namespace) — Meta Commerce
 * Manager ga povlači po rasporedu (Data source → Scheduled feed).
 *
 * U feed idu samo OBJAVLJENI proizvodi s uključenim "Meta katalog" (admin
 * → proizvod → tab META KATALOG) i s cijenom. Feed nikad ne sadrži nabavnu
 * cijenu, maržu, kupce ni ključeve — vidi listFeedProizvodi/uFeedStavku.
 *
 * Keš 15 min na CDN-u: Meta ionako povlači najčešće jednom na sat, a
 * izmjena cijene/zaliha u adminu se vidi u feedu najkasnije za 15 min.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const stavke = (await listFeedProizvodi())
      .filter((p) => p.postavke.ukljucen && p.cijena !== null && p.cijena > 0)
      .map(uFeedStavku)
      .filter((s) => s.image_link);
    return new Response(renderFeedXml(stavke), {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, s-maxage=900, stale-while-revalidate=300",
      },
    });
  } catch (e) {
    console.error("[meta-feed] pao:", e);
    return new Response("Feed trenutno nije dostupan.", { status: 503 });
  }
}
