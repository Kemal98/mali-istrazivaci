import { NextResponse } from "next/server";
import { getPostavke, postaviUkljucenost, savePostavke } from "@/lib/metaKatalog/repo";

// /api/admin/* je zaštićen prijavom (proxy.ts).

/** GET ?id=prod_... → postavke kataloga za jedan proizvod. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "Nedostaje id." }, { status: 400 });
  return NextResponse.json({ postavke: await getPostavke(id) });
}

/** PUT { id, postavke } → snimi postavke jednog proizvoda. */
export async function PUT(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { id?: unknown; postavke?: unknown };
  const id = typeof b.id === "string" ? b.id.slice(0, 64) : "";
  if (!id) return NextResponse.json({ error: "Nedostaje id." }, { status: 400 });
  return NextResponse.json({ postavke: await savePostavke(id, b.postavke) });
}

/** POST { ids: [...], ukljucen: true|false } → uključi/isključi više proizvoda odjednom. */
export async function POST(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { ids?: unknown; ukljucen?: unknown };
  const ids = Array.isArray(b.ids)
    ? b.ids.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 64)).slice(0, 500)
    : [];
  await postaviUkljucenost(ids, b.ukljucen === true);
  return NextResponse.json({ ok: true });
}
