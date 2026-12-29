import { newId, nowIso, parseJson, sql, transakcija } from "./db";
import {
  Block,
  GlobalSettings,
  Hero,
  Media,
  Product,
  ProductBundle,
  ProductStatus,
  ProductUpsell,
  PublishedData,
  ResolvedUpsell,
  Review,
  Seo,
  SocialProofPozicija,
  Template,
  defaultHero,
  suggestPaketi,
} from "./types";
import { CATEGORY_KEYS } from "../home/types";
import { slugify, uniqueSlug } from "./slug";
import { withCorrectBundleQuantity } from "./bundles";

// Sve funkcije su async jer Postgres driver je async (SQLite je bio sinhron).
// Pozivaoci (API rute i server komponente) rade `await`.

/* ---------------------------------- red -> objekt ---------------------------------- */

type Row = Record<string, unknown>;

function rowToProduct(r: Row): Product {
  return {
    id: String(r.id),
    naziv: String(r.naziv ?? ""),
    slug: String(r.slug ?? ""),
    sku: String(r.sku ?? ""),
    kategorija: String(r.kategorija ?? ""),
    shopKategorija: (CATEGORY_KEYS as readonly string[]).includes(
      r.shop_kategorija as string
    )
      ? (r.shop_kategorija as Product["shopKategorija"])
      : "",
    status: (String(r.status) === "published" ? "published" : "draft") as ProductStatus,
    cijena: r.cijena === null || r.cijena === undefined ? null : Number(r.cijena),
    staraCijena:
      r.stara_cijena === null || r.stara_cijena === undefined
        ? null
        : Number(r.stara_cijena),
    nabavnaCijena:
      r.nabavna_cijena === null || r.nabavna_cijena === undefined
        ? null
        : Number(r.nabavna_cijena),
    badge: String(r.badge ?? ""),
    hero: { ...defaultHero(), ...parseJson<Partial<Hero>>(r.hero as string, {}) },
    seo: parseJson<Seo>(r.seo as string, {}),
    sections: parseJson<Block[]>(r.sections as string, []),
    paketiAktivni: Boolean(r.paketi_aktivni),
    paketi: parseJson<ProductBundle[]>(r.paketi as string, []),
    publishedHero: r.published_hero
      ? { ...defaultHero(), ...parseJson<Partial<Hero>>(r.published_hero as string, {}) }
      : null,
    publishedSections: r.published_sections
      ? parseJson<Block[]>(r.published_sections as string, [])
      : null,
    publishedData: r.published_data
      ? parseJson<PublishedData | null>(r.published_data as string, null)
      : null,
    publishedPaketiAktivni: Boolean(r.published_paketi_aktivni),
    publishedPaketi: r.published_paketi
      ? parseJson<ProductBundle[]>(r.published_paketi as string, [])
      : null,
    prikaziNaPocetnoj: r.prikazi_na_pocetnoj !== false,
    rasprodano: Boolean(r.rasprodano),
    upsell: {
      aktivan: Boolean(r.upsell_aktivan),
      targetId: r.upsell_target_id ? String(r.upsell_target_id) : null,
      cijena: Number(r.upsell_cijena ?? 0),
      tekst: String(r.upsell_tekst ?? ""),
    },
    publishedUpsell: r.published_upsell_aktivan || r.published_upsell_target_id
      ? {
          aktivan: Boolean(r.published_upsell_aktivan),
          targetId: r.published_upsell_target_id ? String(r.published_upsell_target_id) : null,
          cijena: Number(r.published_upsell_cijena ?? 0),
          tekst: String(r.published_upsell_tekst ?? ""),
        }
      : null,
    socialProofAktivno: Boolean(r.social_proof_aktivno),
    publishedSocialProofAktivno: Boolean(r.published_social_proof_aktivno),
    socialProofPozicija: (r.social_proof_pozicija as SocialProofPozicija) ?? "iznad_cijene",
    publishedSocialProofPozicija:
      (r.published_social_proof_pozicija as SocialProofPozicija) ?? "iznad_cijene",
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    publishedAt: r.published_at ? String(r.published_at) : null,
  };
}

function rowToReview(r: Row): Review {
  return {
    id: String(r.id),
    productId: r.product_id ? String(r.product_id) : null,
    ime: String(r.ime ?? ""),
    inicijal: String(r.inicijal ?? ""),
    rating: Number(r.rating ?? 5),
    tekst: String(r.tekst ?? ""),
    verified: Boolean(r.verified),
    slika: String(r.slika ?? ""),
    datum: String(r.datum ?? ""),
    status: String(r.status) === "hidden" ? "hidden" : "published",
    sortOrder: Number(r.sort_order ?? 0),
    featuredHomepage: Boolean(r.featured_homepage),
    featuredProductPage: Boolean(r.featured_product_page),
  };
}

function rowToMedia(r: Row): Media {
  return {
    id: String(r.id),
    filename: String(r.filename),
    url: String(r.url),
    alt: String(r.alt ?? ""),
    mime: String(r.mime ?? ""),
    size: Number(r.size ?? 0),
    storageKey: String(r.storage_key ?? ""),
    createdAt: String(r.created_at),
  };
}

/* ---------------------------------- proizvodi ---------------------------------- */

export async function listProducts(search?: string): Promise<Product[]> {
  const db = sql();
  const rows = search
    ? await db<Row[]>`
        SELECT * FROM products
         WHERE deleted_at IS NULL
           AND (naziv ILIKE ${"%" + search + "%"} OR slug ILIKE ${"%" + search + "%"})
         ORDER BY updated_at DESC`
    : await db<Row[]>`
        SELECT * FROM products WHERE deleted_at IS NULL ORDER BY updated_at DESC`;
  return rows.map(rowToProduct);
}

/**
 * Proizvodi za dropdown u admin formama za ručni unos narudžbe (vidi
 * AddOrderButton.tsx i zamjena u OrderDetail.tsx) — "objavljeno" ILI
 * stari ("prod_static_…") proizvodi, koji imaju svoju ručno kodiranu
 * stranicu izvan CMS-a (vidi RattleCheckout.tsx i sl.) i zato nikad ne
 * prolaze kroz "Objavi", iako su stvarno u prodaji.
 */
export function orderableProducts(
  products: Product[]
): { id: string; naziv: string; cijena: number | null }[] {
  return products
    .filter(
      (p) => (p.status === "published" || p.id.startsWith("prod_static_")) && p.cijena !== null
    )
    .map((p) => ({ id: p.id, naziv: p.naziv, cijena: p.cijena }));
}

export async function getProduct(id: string): Promise<Product | null> {
  const rows = await sql()<Row[]>`
    SELECT * FROM products WHERE id = ${id} AND deleted_at IS NULL`;
  return rows[0] ? rowToProduct(rows[0]) : null;
}

/**
 * Samo nabavna cijena, za snapshot na narudžbi. Checkout je "hot path" —
 * nema smisla vući cijeli proizvod (hero/sections JSON) samo za jedan broj.
 */
export async function getProductCostPrice(id: string): Promise<number | null> {
  const rows = await sql()<{ nabavna_cijena: number | null }[]>`
    SELECT nabavna_cijena FROM products
     WHERE id = ${id} AND deleted_at IS NULL`;
  const v = rows[0]?.nabavna_cijena;
  return v === null || v === undefined ? null : Number(v);
}

/**
 * Server-side provjera izabranog paketa pri narudžbi — NIKAD se ne
 * vjeruje cijeni/količini koju pošalje browser (vidi createOrder u
 * orders/service.ts). Namjerno čita SAMO published_paketi (ono što je
 * javna stranica stvarno prikazala), ne draft `paketi` — admin možda u
 * tom trenutku uređuje druge cijene koje kupac nikad nije vidio.
 */
export async function getPublishedProductBundle(
  productId: string,
  bundleId: string
): Promise<ProductBundle | null> {
  const rows = await sql()<{ published_paketi_aktivni: boolean; published_paketi: string | null }[]>`
    SELECT published_paketi_aktivni, published_paketi FROM products
     WHERE id = ${productId} AND deleted_at IS NULL AND status = 'published'`;
  const r = rows[0];
  if (!r || !r.published_paketi_aktivni || !r.published_paketi) return null;
  const list = parseJson<ProductBundle[]>(r.published_paketi, []);
  const bundle = list.find((b) => b.id === bundleId);
  return bundle ? withCorrectBundleQuantity(bundle) : null;
}

/**
 * Server-side provjera cross-sell/upsell ponude pri narudžbi — isti
 * razlog kao getPublishedProductBundle: NIKAD se ne vjeruje cijeni/tekstu
 * koju pošalje browser. Vraća i naziv/cijenu CILJNOG proizvoda (za drugu,
 * povezanu narudžbu — vidi orders/service.ts) — target MORA biti CMS
 * proizvod (ima red u products), legacy stranice (SAT MIRA i sl.) nisu
 * podržane ni kao izvor ni kao cilj ove ponude.
 */
export async function getPublishedUpsell(
  productId: string
): Promise<{ targetId: string; targetNaziv: string; cijena: number; tekst: string } | null> {
  const rows = await sql()<
    { published_upsell_aktivan: boolean; published_upsell_target_id: string | null; published_upsell_cijena: number; published_upsell_tekst: string }[]
  >`
    SELECT published_upsell_aktivan, published_upsell_target_id, published_upsell_cijena, published_upsell_tekst
      FROM products WHERE id = ${productId} AND deleted_at IS NULL AND status = 'published'`;
  const r = rows[0];
  if (!r || !r.published_upsell_aktivan || !r.published_upsell_target_id) return null;

  const target = await sql()<{ naziv: string }[]>`
    SELECT naziv FROM products
     WHERE id = ${r.published_upsell_target_id} AND deleted_at IS NULL AND status = 'published'`;
  if (!target[0]) return null;

  return {
    targetId: r.published_upsell_target_id,
    targetNaziv: target[0].naziv,
    cijena: Number(r.published_upsell_cijena ?? 0),
    tekst: String(r.published_upsell_tekst ?? ""),
  };
}

/**
 * Razrješava sliku/naziv ciljnog proizvoda za prikaz cross-sell checkbox-a
 * u checkoutu (vidi CmsCheckout.tsx). `preview: true` (nacrt editora) čita
 * draft podatke ciljnog proizvoda; inače (javna stranica) čita SAMO
 * objavljene — ako ciljni proizvod nije (više) objavljen, vraća `null` i
 * checkout jednostavno ne prikazuje cross-sell, umjesto da pokaže praznu
 * sliku.
 */
export async function resolveUpsellDisplay(
  upsell: ProductUpsell | null,
  opts: { preview: boolean }
): Promise<ResolvedUpsell | null> {
  if (!upsell || !upsell.aktivan || !upsell.targetId) return null;
  const target = await getProduct(upsell.targetId);
  if (!target) return null;

  if (opts.preview) {
    return { ...upsell, slika: target.hero.slika, targetNaziv: target.naziv };
  }
  if (target.status !== "published" || !target.publishedHero) return null;
  return {
    ...upsell,
    slika: target.publishedHero.slika,
    targetNaziv: target.publishedData?.naziv ?? target.naziv,
  };
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const rows = await sql()<Row[]>`
    SELECT * FROM products WHERE slug = ${slug} AND deleted_at IS NULL`;
  return rows[0] ? rowToProduct(rows[0]) : null;
}

/** Samo objavljeni proizvodi — ovo čita javna stranica. */
export async function getPublishedBySlug(slug: string): Promise<Product | null> {
  const p = await getProductBySlug(slug);
  if (!p || p.status !== "published" || !p.publishedSections) return null;
  return p;
}

export async function listPublishedSlugs(): Promise<string[]> {
  const rows = await sql()<Row[]>`
    SELECT slug FROM products
     WHERE deleted_at IS NULL AND status = 'published'
       AND published_sections IS NOT NULL`;
  return rows.map((r) => String(r.slug));
}

export async function slugTaken(slug: string, exceptId?: string): Promise<boolean> {
  const rows = await sql()<Row[]>`
    SELECT id FROM products
     WHERE slug = ${slug} AND deleted_at IS NULL
       AND (${exceptId ?? null}::text IS NULL OR id <> ${exceptId ?? ""})`;
  return rows.length > 0;
}

export async function allSlugs(): Promise<string[]> {
  const rows = await sql()<Row[]>`
    SELECT slug FROM products WHERE deleted_at IS NULL`;
  return rows.map((r) => String(r.slug));
}

export interface CreateProductInput {
  naziv: string;
  slug?: string;
  templateId?: string | null;
  copyFromId?: string | null;
}

export async function createProduct(input: CreateProductInput): Promise<Product> {
  const id = newId("prod");
  const ts = nowIso();
  const base = input.slug?.trim() ? slugify(input.slug) : slugify(input.naziv);
  const slug = uniqueSlug(base || "novi-proizvod", await allSlugs());

  let hero = defaultHero();
  let sections: Block[] = [];
  let cijena: number | null = null;
  let staraCijena: number | null = null;
  let nabavnaCijena: number | null = null;
  let badge = "";

  if (input.copyFromId) {
    const src = await getProduct(input.copyFromId);
    if (src) {
      hero = { ...src.hero };
      sections = regenIds(src.sections);
      cijena = src.cijena;
      staraCijena = src.staraCijena;
      nabavnaCijena = src.nabavnaCijena;
      badge = src.badge;
    }
  } else if (input.templateId) {
    const t = await getTemplate(input.templateId);
    if (t) {
      hero = { ...t.hero };
      sections = regenIds(t.sections);
    }
  }

  hero.naslovLinija1 = hero.naslovLinija1 || input.naziv;

  await sql()`
    INSERT INTO products
      (id, naziv, slug, sku, kategorija, shop_kategorija, status, cijena, stara_cijena,
       nabavna_cijena, badge, hero, seo, sections, created_at, updated_at)
    VALUES (${id}, ${input.naziv}, ${slug}, '', '', '', 'draft', ${cijena},
            ${staraCijena}, ${nabavnaCijena}, ${badge}, ${JSON.stringify(hero)}, ${"{}"},
            ${JSON.stringify(sections)}, ${ts}, ${ts})`;
  // paketi_aktivni/paketi ostaju na DEFAULT iz šeme (isključeno, []) —
  // novi proizvod se uvijek ponaša kao bez paketa dok admin sam ne uključi.

  return (await getProduct(id))!;
}

function regenIds(sections: Block[]): Block[] {
  return sections.map((s) => ({ ...s, id: newId("blk") }));
}

export interface UpdateProductInput {
  naziv?: string;
  slug?: string;
  sku?: string;
  kategorija?: string;
  shopKategorija?: Product["shopKategorija"];
  cijena?: number | null;
  staraCijena?: number | null;
  nabavnaCijena?: number | null;
  badge?: string;
  hero?: Hero;
  seo?: Seo;
  sections?: Block[];
  paketiAktivni?: boolean;
  paketi?: ProductBundle[];
  prikaziNaPocetnoj?: boolean;
  rasprodano?: boolean;
  upsell?: ProductUpsell;
  socialProofAktivno?: boolean;
  socialProofPozicija?: SocialProofPozicija;
}

/** Sprema NACRT. Nikad ne mijenja objavljenu verziju. */
export async function updateProduct(
  id: string,
  patch: UpdateProductInput
): Promise<Product | null> {
  const cur = await getProduct(id);
  if (!cur) return null;

  // Prvi put kad proizvod dobije cijenu (bio null), a nikad nije imao
  // paket — automatski upiši PRIJEDLOG (1/2/3 kom), ugašen (paketiAktivni
  // ostaje false dok admin sam ne uključi). NAPOMENA: klijent (ProductEditor)
  // šalje CIJELI nacrt pri autosave-u, pa patch.paketi NIJE undefined nego
  // "[]" (još netaknut) — zato se ovdje gleda cur.paketi, ne patch.paketi.
  const dobijaCijenuPrviPut =
    cur.cijena === null && patch.cijena != null && cur.paketi.length === 0;
  if (dobijaCijenuPrviPut) {
    patch = { ...patch, paketi: suggestPaketi(patch.cijena as number) };
  }

  let slug = cur.slug;
  if (patch.slug !== undefined) {
    const s = slugify(patch.slug);
    if (s && s !== cur.slug) slug = (await slugTaken(s, id)) ? cur.slug : s;
  }

  const next = {
    naziv: patch.naziv ?? cur.naziv,
    slug,
    sku: patch.sku ?? cur.sku,
    kategorija: patch.kategorija ?? cur.kategorija,
    shopKategorija: patch.shopKategorija ?? cur.shopKategorija,
    cijena: patch.cijena !== undefined ? patch.cijena : cur.cijena,
    staraCijena:
      patch.staraCijena !== undefined ? patch.staraCijena : cur.staraCijena,
    nabavnaCijena:
      patch.nabavnaCijena !== undefined ? patch.nabavnaCijena : cur.nabavnaCijena,
    badge: patch.badge ?? cur.badge,
    hero: patch.hero ?? cur.hero,
    seo: patch.seo ?? cur.seo,
    sections: patch.sections ?? cur.sections,
    paketiAktivni: patch.paketiAktivni ?? cur.paketiAktivni,
    paketi: patch.paketi ?? cur.paketi,
    prikaziNaPocetnoj: patch.prikaziNaPocetnoj ?? cur.prikaziNaPocetnoj,
    rasprodano: patch.rasprodano ?? cur.rasprodano,
    upsell: patch.upsell ?? cur.upsell,
    socialProofAktivno: patch.socialProofAktivno ?? cur.socialProofAktivno,
    socialProofPozicija: patch.socialProofPozicija ?? cur.socialProofPozicija,
  };

  await sql()`
    UPDATE products SET
      naziv = ${next.naziv},
      slug = ${next.slug},
      sku = ${next.sku},
      kategorija = ${next.kategorija},
      shop_kategorija = ${next.shopKategorija},
      cijena = ${next.cijena},
      stara_cijena = ${next.staraCijena},
      nabavna_cijena = ${next.nabavnaCijena},
      badge = ${next.badge},
      hero = ${JSON.stringify(next.hero)},
      seo = ${JSON.stringify(next.seo)},
      sections = ${JSON.stringify(next.sections)},
      paketi_aktivni = ${next.paketiAktivni},
      paketi = ${JSON.stringify(next.paketi)},
      prikazi_na_pocetnoj = ${next.prikaziNaPocetnoj},
      rasprodano = ${next.rasprodano},
      upsell_aktivan = ${next.upsell.aktivan},
      upsell_target_id = ${next.upsell.targetId},
      upsell_cijena = ${next.upsell.cijena},
      upsell_tekst = ${next.upsell.tekst},
      social_proof_aktivno = ${next.socialProofAktivno},
      social_proof_pozicija = ${next.socialProofPozicija},
      updated_at = ${nowIso()}
     WHERE id = ${id}`;

  return getProduct(id);
}

/**
 * Jednim klikom (admin dugme na listi proizvoda): popuni PRIJEDLOG paketa
 * (1/2/3 kom, isti -10%/-21% kao rotirajuće zvečke) za SVAKI proizvod koji
 * već ima cijenu, ali nema ni jedan paket — bez obzira je li cijenu dobio
 * prije ili nakon što je ovaj sistem napravljen (zato se ovo ne pokriva
 * samo "prvi put dobija cijenu" granom gore, koja hvata samo nove
 * proizvode). Ugašeno (paketiAktivni ostaje false) — admin i dalje sam
 * pregleda i uključuje svaki, kao i do sad; ovo samo štedi kucanje.
 */
export async function suggestPaketiForAllProducts(): Promise<number> {
  const products = await listProducts();
  const kandidati = products.filter(
    (p) => p.cijena !== null && p.paketi.length === 0
  );
  for (const p of kandidati) {
    await updateProduct(p.id, { paketi: suggestPaketi(p.cijena as number) });
  }
  return kandidati.length;
}

export async function validateForPublish(p: Product): Promise<string[]> {
  const errors: string[] = [];
  if (!p.naziv.trim()) errors.push("Dodajte naziv proizvoda prije objave.");
  if (!p.slug.trim()) errors.push("Dodajte URL (slug) prije objave.");
  if (p.cijena === null || Number.isNaN(p.cijena))
    errors.push("Dodajte cijenu prije objave.");
  if (!p.hero.slika) errors.push("Dodajte glavnu fotografiju prije objave.");
  if (await slugTaken(p.slug, p.id))
    errors.push("Taj URL (slug) već koristi drugi proizvod.");
  if (p.upsell.aktivan) {
    if (!p.upsell.targetId) {
      errors.push("Cross-sell je uključen, ali nije izabran proizvod koji se nudi.");
    } else {
      const target = await getProduct(p.upsell.targetId);
      if (!target || target.status !== "published") {
        errors.push("Proizvod izabran za cross-sell ponudu ne postoji ili nije objavljen.");
      }
    }
  }
  return errors;
}

/** Objavljuje nacrt — kopira draft u published snapshot. */
export async function publishProduct(
  id: string
): Promise<{ ok: boolean; errors: string[]; slug?: string }> {
  const p = await getProduct(id);
  if (!p) return { ok: false, errors: ["Proizvod ne postoji."] };

  const errors = await validateForPublish(p);
  if (errors.length) return { ok: false, errors };

  const pub: PublishedData = {
    naziv: p.naziv,
    cijena: p.cijena,
    staraCijena: p.staraCijena,
    badge: p.badge,
    seo: p.seo,
  };

  const ts = nowIso();
  await sql()`
    UPDATE products SET
      status = 'published',
      published_hero = ${JSON.stringify(p.hero)},
      published_sections = ${JSON.stringify(p.sections)},
      published_data = ${JSON.stringify(pub)},
      published_paketi_aktivni = ${p.paketiAktivni},
      published_paketi = ${JSON.stringify(p.paketi)},
      published_upsell_aktivan = ${p.upsell.aktivan},
      published_upsell_target_id = ${p.upsell.targetId},
      published_upsell_cijena = ${p.upsell.cijena},
      published_upsell_tekst = ${p.upsell.tekst},
      published_social_proof_aktivno = ${p.socialProofAktivno},
      published_social_proof_pozicija = ${p.socialProofPozicija},
      published_at = ${ts},
      updated_at = ${ts}
     WHERE id = ${id}`;

  return { ok: true, errors: [], slug: p.slug };
}

export async function unpublishProduct(id: string): Promise<string | null> {
  const p = await getProduct(id);
  if (!p) return null;
  await sql()`
    UPDATE products SET status = 'draft', updated_at = ${nowIso()} WHERE id = ${id}`;
  return p.slug;
}

export async function duplicateProduct(id: string): Promise<Product | null> {
  const src = await getProduct(id);
  if (!src) return null;
  const copy = await createProduct({
    naziv: `${src.naziv} (kopija)`,
    slug: uniqueSlug(`${src.slug}-copy`, await allSlugs()),
    copyFromId: id,
  });
  // kopiraj i SEO/sku/kategoriju/pakete, ali ostaje DRAFT (paketi_aktivni
  // se NAMJERNO ne kopira kao true — admin ponovo potvrdi na kopiji)
  await updateProduct(copy.id, {
    sku: src.sku,
    kategorija: src.kategorija,
    shopKategorija: src.shopKategorija,
    seo: { ...src.seo, canonical: "" },
    paketi: src.paketi.map((b) => ({ ...b, id: `pkt_${Math.random().toString(36).slice(2, 10)}` })),
  });
  // kopiraj recenzije
  for (const r of await listReviews(id)) {
    await createReview({ ...r, id: undefined, productId: copy.id });
  }
  return getProduct(copy.id);
}

export async function softDeleteProduct(id: string): Promise<string | null> {
  const p = await getProduct(id);
  if (!p) return null;
  const now = nowIso();
  await sql()`
    UPDATE products SET deleted_at = ${now}, updated_at = ${now}, status = 'draft'
     WHERE id = ${id}`;
  return p.slug;
}

/** Obrisani proizvodi (zadnjih 200) — za stranicu "Obrisani proizvodi". */
export async function listDeletedProducts(limit = 200): Promise<Product[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM products WHERE deleted_at IS NOT NULL
     ORDER BY deleted_at DESC LIMIT ${limit}`;
  return rows.map(rowToProduct);
}

/**
 * Vrati obrisani proizvod — `getProduct` ga ne vidi (filtrira
 * deleted_at), zato se ovdje čita direktno. Status ostaje kakav je bio
 * (obično "draft", jer ga je i softDeleteProduct tako ostavio) — vraćanje
 * NE objavljuje stranicu nazad, admin to radi svjesno preko "Objavi".
 */
export async function restoreProduct(id: string): Promise<Product | null> {
  const rows = await sql()<Row[]>`
    UPDATE products SET deleted_at = NULL WHERE id = ${id} AND deleted_at IS NOT NULL
    RETURNING *`;
  return rows[0] ? rowToProduct(rows[0]) : null;
}

export async function productStats() {
  const rows = await sql()<Row[]>`
    SELECT
      COUNT(*) AS total,
      COUNT(*) FILTER (WHERE status = 'published') AS published,
      COUNT(*) FILTER (WHERE status = 'draft') AS draft
     FROM products WHERE deleted_at IS NULL`;
  const r = rows[0] ?? {};
  return {
    total: Number(r.total ?? 0),
    published: Number(r.published ?? 0),
    draft: Number(r.draft ?? 0),
  };
}

/* ---------------------------------- media ---------------------------------- */

export async function listMedia(): Promise<Media[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM media WHERE deleted_at IS NULL ORDER BY created_at DESC`;
  return rows.map(rowToMedia);
}

export async function getMedia(id: string): Promise<Media | null> {
  const rows = await sql()<Row[]>`SELECT * FROM media WHERE id = ${id}`;
  return rows[0] ? rowToMedia(rows[0]) : null;
}

export async function createMedia(
  m: Omit<Media, "id" | "createdAt">
): Promise<Media> {
  const id = newId("med");
  await sql()`
    INSERT INTO media (id, filename, url, alt, mime, size, storage_key, created_at)
    VALUES (${id}, ${m.filename}, ${m.url}, ${m.alt}, ${m.mime}, ${m.size},
            ${m.storageKey ?? ""}, ${nowIso()})`;
  return (await getMedia(id))!;
}

export async function updateMediaAlt(id: string, alt: string) {
  await sql()`UPDATE media SET alt = ${alt} WHERE id = ${id}`;
}

export async function softDeleteMedia(id: string) {
  await sql()`UPDATE media SET deleted_at = ${nowIso()} WHERE id = ${id}`;
}

/* ---------------------------------- recenzije ---------------------------------- */

export async function listReviews(productId?: string | null): Promise<Review[]> {
  const db = sql();
  const rows =
    productId === undefined
      ? await db<Row[]>`
          SELECT * FROM reviews WHERE deleted_at IS NULL
           ORDER BY sort_order ASC, created_at ASC`
      : await db<Row[]>`
          SELECT * FROM reviews
           WHERE deleted_at IS NULL
             AND product_id IS NOT DISTINCT FROM ${productId}
           ORDER BY sort_order ASC, created_at ASC`;
  return rows.map(rowToReview);
}

export async function listPublishedReviews(productId: string): Promise<Review[]> {
  const rows = await listReviews(productId);
  return rows.filter((r) => r.status === "published");
}

/**
 * Ručno izabrana šaka STVARNIH recenzija za traku na početnoj (vidi
 * Review.featuredHomepage) — ne sve objavljene, samo one koje je admin
 * istakao. productNaziv je samo za prikaz ("recenzija za X").
 */
export async function listFeaturedHomepageReviews(): Promise<
  (Review & { productNaziv: string })[]
> {
  const rows = await sql()<Row[]>`
    SELECT r.*, p.naziv AS product_naziv FROM reviews r
    LEFT JOIN products p ON p.id = r.product_id
     WHERE r.deleted_at IS NULL AND r.status = 'published' AND r.featured_homepage = true
     ORDER BY r.sort_order ASC, r.created_at ASC`;
  return rows.map((r) => ({ ...rowToReview(r), productNaziv: String(r.product_naziv ?? "") }));
}

export async function createReview(
  r: Partial<Review> & { id?: string | undefined }
): Promise<Review> {
  const id = newId("rev");
  const maxRows = await sql()<Row[]>`
    SELECT COALESCE(MAX(sort_order), -1) AS m FROM reviews
     WHERE product_id IS NOT DISTINCT FROM ${r.productId ?? null}
       AND deleted_at IS NULL`;
  const order = r.sortOrder ?? Number(maxRows[0]?.m ?? -1) + 1;

  await sql()`
    INSERT INTO reviews
      (id, product_id, ime, inicijal, rating, tekst, verified, slika, datum,
       status, sort_order, created_at, featured_homepage, featured_product_page)
    VALUES (
      ${id},
      ${r.productId ?? null},
      ${r.ime ?? ""},
      ${r.inicijal ?? (r.ime ?? "?").trim().charAt(0).toUpperCase()},
      ${r.rating ?? 5},
      ${r.tekst ?? ""},
      ${r.verified !== false},
      ${r.slika ?? ""},
      ${r.datum ?? ""},
      ${r.status === "hidden" ? "hidden" : "published"},
      ${order},
      ${nowIso()},
      ${r.featuredHomepage ?? false},
      ${r.featuredProductPage ?? false})`;

  const rows = await sql()<Row[]>`SELECT * FROM reviews WHERE id = ${id}`;
  return rowToReview(rows[0]);
}

export async function updateReview(id: string, r: Partial<Review>) {
  const rows = await sql()<Row[]>`SELECT * FROM reviews WHERE id = ${id}`;
  if (!rows[0]) return;
  const c = rowToReview(rows[0]);
  await sql()`
    UPDATE reviews SET
      product_id = ${r.productId !== undefined ? r.productId : c.productId},
      ime = ${r.ime ?? c.ime},
      inicijal = ${r.inicijal ?? c.inicijal},
      rating = ${r.rating ?? c.rating},
      tekst = ${r.tekst ?? c.tekst},
      verified = ${r.verified !== undefined ? r.verified : c.verified},
      slika = ${r.slika ?? c.slika},
      datum = ${r.datum ?? c.datum},
      status = ${r.status ?? c.status},
      sort_order = ${r.sortOrder ?? c.sortOrder},
      featured_homepage = ${r.featuredHomepage !== undefined ? r.featuredHomepage : c.featuredHomepage},
      featured_product_page = ${r.featuredProductPage !== undefined ? r.featuredProductPage : c.featuredProductPage}
     WHERE id = ${id}`;
}

export async function softDeleteReview(id: string) {
  await sql()`UPDATE reviews SET deleted_at = ${nowIso()} WHERE id = ${id}`;
}

export async function reorderReviews(ids: string[]) {
  if (!ids.length) return;
  // Jedna transakcija — ili se cijeli novi redoslijed upiše, ili ništa
  await transakcija(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      await tx`UPDATE reviews SET sort_order = ${i} WHERE id = ${ids[i]}`;
    }
  });
}

/* ---------------------------------- šabloni ---------------------------------- */

export async function listTemplates(): Promise<Template[]> {
  const rows = await sql()<Row[]>`
    SELECT * FROM templates ORDER BY is_default DESC, created_at ASC`;
  return rows.map((r) => ({
    id: String(r.id),
    naziv: String(r.naziv),
    hero: { ...defaultHero(), ...parseJson<Partial<Hero>>(r.hero as string, {}) },
    sections: parseJson<Block[]>(r.sections as string, []),
    isDefault: Boolean(r.is_default),
  }));
}

export async function getTemplate(id: string): Promise<Template | null> {
  return (await listTemplates()).find((t) => t.id === id) ?? null;
}

export async function saveTemplate(t: {
  id?: string;
  naziv: string;
  hero: Hero;
  sections: Block[];
  isDefault?: boolean;
}): Promise<Template> {
  const id = t.id ?? newId("tpl");
  const exists = t.id ? await getTemplate(t.id) : null;

  if (exists) {
    await sql()`
      UPDATE templates SET
        naziv = ${t.naziv},
        hero = ${JSON.stringify(t.hero)},
        sections = ${JSON.stringify(t.sections)},
        is_default = ${!!t.isDefault}
       WHERE id = ${id}`;
  } else {
    await sql()`
      INSERT INTO templates (id, naziv, hero, sections, is_default, created_at)
      VALUES (${id}, ${t.naziv}, ${JSON.stringify(t.hero)},
              ${JSON.stringify(t.sections)}, ${!!t.isDefault}, ${nowIso()})`;
  }

  // Samo jedan šablon smije biti podrazumijevani
  if (t.isDefault) {
    await sql()`UPDATE templates SET is_default = false WHERE id <> ${id}`;
  }

  return (await getTemplate(id))!;
}

export async function deleteTemplate(id: string) {
  await sql()`DELETE FROM templates WHERE id = ${id}`;
}

/* ---------------------------------- postavke ---------------------------------- */

const DEFAULT_SETTINGS: GlobalSettings = {
  announcementBar: "Plaćanje pouzećem · Dostava po cijeloj BiH",
  placanjeTekst: "Plaćanje pouzećem",
  dostavaTekst: "Dostava širom BiH",
  garancijaTekst: "🛡️ 14 dana garancije za povrat",
  kontaktEmail: "svijetistrazivaca@gmail.com",
  defaultCtaTekst: "PORUČI SADA",
  footerTekst: "© Mali Istraživači",
  siteClosed: false,
  siteClosedMessage: "Trenutno smo zatvoreni. Vraćamo se uskoro — hvala na strpljenju!",
};

export async function getSettings(): Promise<GlobalSettings> {
  const rows = await sql()<Row[]>`SELECT value FROM settings WHERE key = 'global'`;
  return {
    ...DEFAULT_SETTINGS,
    ...parseJson<Partial<GlobalSettings>>(rows[0]?.value as string, {}),
  };
}

export async function saveSettings(s: Partial<GlobalSettings>) {
  const merged = { ...(await getSettings()), ...s };
  await sql()`
    INSERT INTO settings (key, value) VALUES ('global', ${JSON.stringify(merged)})
    ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
}
