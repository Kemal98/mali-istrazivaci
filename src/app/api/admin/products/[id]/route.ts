import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { KOLEKCIJE_TAG } from "@/lib/kolekcije/repo";
import {
  duplicateProduct,
  getProduct,
  publishProduct,
  restoreProduct,
  softDeleteProduct,
  unpublishProduct,
  updateProduct,
} from "@/lib/cms/repo";
import {
  bool,
  num,
  sanitizeBundles,
  sanitizeHero,
  sanitizeSeo,
  sanitizeSections,
  sanitizeUpsell,
  str,
} from "@/lib/cms/sanitize";
import { CATEGORY_KEYS } from "@/lib/home/types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) return NextResponse.json({ error: "Nema proizvoda." }, { status: 404 });
  return NextResponse.json({ product });
}

/** Sprema NACRT (ne objavljuje). */
export async function PATCH(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const patch: Parameters<typeof updateProduct>[1] = {};
  if (body.naziv !== undefined) patch.naziv = str(body.naziv);
  if (body.slug !== undefined) patch.slug = str(body.slug, 120);
  if (body.sku !== undefined) patch.sku = str(body.sku, 60);
  if (body.kategorija !== undefined) patch.kategorija = str(body.kategorija, 60);
  if (body.shopKategorija !== undefined) {
    const v = str(body.shopKategorija, 20);
    patch.shopKategorija = (CATEGORY_KEYS as readonly string[]).includes(v)
      ? (v as (typeof CATEGORY_KEYS)[number])
      : "";
  }
  if (body.cijena !== undefined) patch.cijena = num(body.cijena);
  if (body.staraCijena !== undefined) patch.staraCijena = num(body.staraCijena);
  if (body.nabavnaCijena !== undefined) patch.nabavnaCijena = num(body.nabavnaCijena);
  if (body.badge !== undefined) patch.badge = str(body.badge, 40);
  if (body.hero !== undefined) patch.hero = sanitizeHero(body.hero);
  if (body.seo !== undefined) patch.seo = sanitizeSeo(body.seo);
  if (body.sections !== undefined) patch.sections = sanitizeSections(body.sections);
  if (body.paketiAktivni !== undefined) patch.paketiAktivni = bool(body.paketiAktivni);
  if (body.paketi !== undefined) patch.paketi = sanitizeBundles(body.paketi);
  if (body.prikaziNaPocetnoj !== undefined) patch.prikaziNaPocetnoj = bool(body.prikaziNaPocetnoj);
  if (body.rasprodano !== undefined) patch.rasprodano = bool(body.rasprodano);
  if (body.upsell !== undefined) patch.upsell = sanitizeUpsell(body.upsell);
  if (body.socialProofAktivno !== undefined) patch.socialProofAktivno = bool(body.socialProofAktivno);
  if (body.socialProofPozicija !== undefined) {
    patch.socialProofPozicija =
      body.socialProofPozicija === "ispod_naslova" ? "ispod_naslova" : "iznad_cijene";
  }

  const product = await updateProduct(id, patch);
  if (!product) return NextResponse.json({ error: "Nema proizvoda." }, { status: 404 });
  // "rasprodano" važi odmah (bez objave) — i na karticama u kolekcijama
  if (patch.rasprodano !== undefined) revalidateTag(KOLEKCIJE_TAG, { expire: 0 });
  return NextResponse.json({ product });
}

/** action: publish | unpublish | duplicate */
export async function POST(request: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const action = str(body?.action, 30);

  if (action === "publish") {
    const res = await publishProduct(id);
    if (!res.ok) return NextResponse.json({ errors: res.errors }, { status: 400 });
    // Javna stranica je keširana (ISR) — nakon objave je odmah osvježi,
    // da se izmjena vidi bez čekanja i bez force-dynamic na svaki pregled.
    // "/" se osvježava i, jer se nova/skinuta kartica pojavljuje/nestaje
    // sa početne stranice (HomeProductGrid čita objavljene CMS proizvode).
    if (res.slug) {
      revalidatePath(`/${res.slug}`);
      revalidatePath("/");
    }
    // kartice u prodajnim kolekcijama čitaju objavljenu verziju proizvoda
    revalidateTag(KOLEKCIJE_TAG, { expire: 0 });
    return NextResponse.json({ product: await getProduct(id) });
  }

  if (action === "unpublish") {
    const slug = await unpublishProduct(id);
    if (slug) {
      revalidatePath(`/${slug}`);
      revalidatePath("/");
    }
    revalidateTag(KOLEKCIJE_TAG, { expire: 0 });
    return NextResponse.json({ product: await getProduct(id) });
  }

  if (action === "duplicate") {
    const copy = await duplicateProduct(id);
    if (!copy) return NextResponse.json({ error: "Nema proizvoda." }, { status: 404 });
    return NextResponse.json({ product: copy });
  }

  if (action === "restore") {
    const product = await restoreProduct(id);
    if (!product) return NextResponse.json({ error: "Nema obrisanog proizvoda." }, { status: 404 });
    return NextResponse.json({ product });
  }

  return NextResponse.json({ error: "Nepoznata akcija." }, { status: 400 });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const slug = await softDeleteProduct(id);
  if (slug) {
    revalidatePath(`/${slug}`);
    revalidatePath("/");
  }
  revalidateTag(KOLEKCIJE_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}
