import { NextResponse } from "next/server";
import { createProductFromHtml } from "@/lib/cms/htmlImport";
import type { ParsedStaticProduct } from "@/lib/cms/htmlImportParse";

// Tijelo je malo (par KB) — slike su VEĆ uploadovane na storage prije ovog
// poziva (vidi HtmlImportButton.tsx), ovdje stižu samo gotovi URL-ovi.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as ParsedStaticProduct | null;
  if (!body || !body.naziv) {
    return NextResponse.json({ error: "Nedostaju podaci za uvoz." }, { status: 400 });
  }
  try {
    const productId = await createProductFromHtml(body);
    return NextResponse.json({ ok: true, productId });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Greška pri uvozu." },
      { status: 500 }
    );
  }
}
