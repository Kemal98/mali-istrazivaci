import { NextResponse } from "next/server";
import { provjeriKorpu } from "@/lib/kolekcije/order";

/**
 * JAVNO: trenutne cijene, dostupnost i dostava za stavke iz korpe (browser
 * ih pamti u localStorage, a admin je u međuvremenu možda promijenio
 * cijenu ili završio akciju). Samo čita — ništa se ne upisuje. Vraća samo
 * javne podatke (naziv, prodajna i precrtana cijena), bez nabavnih cijena.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Neispravan zahtjev." }, { status: 400 });
  }
  try {
    const p = await provjeriKorpu(body.stavke);
    return NextResponse.json(p, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[korpa/provjera] pao:", e);
    return NextResponse.json({ error: "Provjera trenutno nije moguća." }, { status: 500 });
  }
}
