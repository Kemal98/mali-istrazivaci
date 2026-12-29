import { NextResponse, after } from "next/server";
import { getKolekcijaBySlug } from "@/lib/kolekcije/repo";
import { DOGADJAJI, zabiljezi, type Dogadjaj } from "@/lib/kolekcije/statistika";

/**
 * JAVNO: +1 na dnevni brojač kolekcije (posjeta / pregled / korpa /
 * checkout). Samo broj — bez kolačića, IP-a ili bilo kakvih podataka o
 * posjetiocu. Prima samo postojeće objavljene kolekcije i poznate
 * događaje, pa se tabela ne može puniti izmišljenim vrijednostima.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(await request.text()) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const kolekcija = typeof body.kolekcija === "string" ? body.kolekcija.slice(0, 80) : "";
  const dogadjaj = body.dogadjaj as Dogadjaj;
  if (!kolekcija || !DOGADJAJI.includes(dogadjaj)) return new NextResponse(null, { status: 204 });

  // botovi/preview alati (npr. Facebook crawler) ne broje se kao posjete
  const ua = request.headers.get("user-agent") ?? "";
  if (/bot|crawler|spider|facebookexternalhit|preview|headless/i.test(ua)) return new NextResponse(null, { status: 204 });

  after(async () => {
    const k = await getKolekcijaBySlug(kolekcija).catch(() => null);
    if (k?.status === "published") await zabiljezi(kolekcija, dogadjaj);
  });
  return new NextResponse(null, { status: 204 });
}
