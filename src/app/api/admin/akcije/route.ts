import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { listAkcije, saveAkcije } from "@/lib/akcije/repo";

// /api/admin/* je zaštićen prijavom (proxy.ts).
export async function GET() {
  return NextResponse.json({ akcije: await listAkcije() });
}

export async function PUT(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { akcije?: unknown };
  const akcije = await saveAkcije(b.akcije);
  // sve akcijske stranice (lista + proizvodi unutar akcije) odmah osvježi
  revalidatePath("/akcija", "layout");
  return NextResponse.json({ akcije });
}
