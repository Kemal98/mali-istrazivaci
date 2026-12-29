import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import {
  KOLEKCIJE_TAG,
  getKorpaPostavke,
  listKolekcije,
  saveKolekcija,
  saveKorpaPostavke,
} from "@/lib/kolekcije/repo";

// ADMIN (zaštićeno u proxy.ts): lista kolekcija, snimanje, postavke korpe.
// Svako snimanje odmah osvježi keš javnih stranica kolekcija.

const osvjezi = () => revalidateTag(KOLEKCIJE_TAG, { expire: 0 });

export async function GET() {
  const [kolekcije, postavke] = await Promise.all([listKolekcije(), getKorpaPostavke()]);
  return NextResponse.json({ kolekcije, postavke });
}

/** Snimi kolekciju (nova ako id ne postoji). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { kolekcija?: unknown } | null;
  if (!body?.kolekcija) return NextResponse.json({ error: "Nedostaje kolekcija." }, { status: 400 });
  const res = await saveKolekcija(body.kolekcija);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 409 });
  osvjezi();
  return NextResponse.json({ kolekcija: res.kolekcija });
}

/** Postavke korpe (besplatna dostava, preporuke). */
export async function PUT(request: Request) {
  const body = (await request.json().catch(() => null)) as { postavke?: unknown } | null;
  if (!body?.postavke) return NextResponse.json({ error: "Nedostaju postavke." }, { status: 400 });
  const postavke = await saveKorpaPostavke(body.postavke);
  osvjezi();
  return NextResponse.json({ postavke });
}
