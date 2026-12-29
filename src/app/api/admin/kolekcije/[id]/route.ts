import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { KOLEKCIJE_TAG, deleteKolekcija, duplicateKolekcija, getKolekcija } from "@/lib/kolekcije/repo";

// ADMIN (zaštićeno u proxy.ts): jedna kolekcija — dupliranje, brisanje.

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const k = await getKolekcija(id);
  if (!k) return NextResponse.json({ error: "Nema kolekcije." }, { status: 404 });
  return NextResponse.json({ kolekcija: k });
}

/** { akcija: "dupliraj" } — kopija ide kao nacrt. */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { akcija?: string };
  if (body.akcija !== "dupliraj") return NextResponse.json({ error: "Nepoznata akcija." }, { status: 400 });
  const kopija = await duplicateKolekcija(id);
  if (!kopija) return NextResponse.json({ error: "Nema kolekcije." }, { status: 404 });
  return NextResponse.json({ kolekcija: kopija });
}

/** Briše samo kolekciju — proizvodi i narudžbe ostaju netaknuti. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  await deleteKolekcija(id);
  revalidateTag(KOLEKCIJE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}
