import { NextResponse } from "next/server";
import { parseChatGptImport } from "@/lib/cms/chatgptImport";
import { createProduct, updateProduct } from "@/lib/cms/repo";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text : "";
  if (text.length > 200_000) {
    return NextResponse.json({ errors: ["Tekst je predugačak (više od 200.000 znakova)."] }, { status: 400 });
  }

  const parsed = parseChatGptImport(text);
  if (!parsed.ok) return NextResponse.json({ errors: parsed.errors }, { status: 400 });

  const d = parsed.draft;
  try {
    const product = await createProduct({ naziv: d.naziv });
    await updateProduct(product.id, {
      hero: d.hero,
      sections: d.sections,
      cijena: d.cijena,
      staraCijena: d.staraCijena,
      badge: d.badge,
      kategorija: d.kategorija,
      shopKategorija: d.shopKategorija,
      seo: d.metaOpis ? { description: d.metaOpis } : {},
    });
    // Odvojen poziv: prvi updateProduct sa cijenom upiše automatski prijedlog
    // paketa i pregazio bi pakete poslane u istom pozivu.
    if (d.paketi) await updateProduct(product.id, { paketi: d.paketi, paketiAktivni: false });
    return NextResponse.json({ ok: true, productId: product.id, upozorenja: parsed.upozorenja });
  } catch (e) {
    return NextResponse.json(
      { errors: [e instanceof Error ? e.message : "Greška pri upisu u bazu."] },
      { status: 500 }
    );
  }
}
