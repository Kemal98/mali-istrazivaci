import postgres from "postgres";

// Postgres (Supabase). Prije je ovdje bio SQLite fajl, ali shop je na
// Vercelu — tamo je disk efemeran, pa bi se baza brisala na svaki deploy.
//
// Konekcija ide preko Supabase POOLER-a (port 6543, transaction mode), jer
// serverless funkcije prave mnogo kratkih konekcija. Zato i `prepare: false`
// — pgBouncer u transaction modu ne podržava prepared statemente.
const CONN = process.env.DATABASE_URL ?? "";

// Klijent se kešira na globalThis, ne u modulskoj varijabli: u dev-u
// Turbopack re-instancira module na hot-reload, pa bi se svaki put
// otvarao novi pool i konekcije bi se gomilale prema Supabaseu.
const g = globalThis as { __miSql?: postgres.Sql };

export function sql(): postgres.Sql {
  if (g.__miSql) return g.__miSql;
  if (!CONN) {
    throw new Error(
      "DATABASE_URL nije postavljen. Upišite Supabase connection string " +
        "(Connection pooling / Transaction mode, port 6543) u .env.local."
    );
  }
  const opcije = {
    prepare: false,
    // Malo konekcija jer na Vercelu svaka serverless instanca drži svoj
    // pool. Ako pool zatreba više paralelnih upita nego što ima mjesta,
    // ostali čekaju u redu (vidi komentare u orders/repo.ts).
    max: 5,
    // JEDAN upit po konekciji u isto vrijeme. postgres.js inače "pipelinuje"
    // (šalje sljedeći upit na konekciju koja još čeka odgovor) čim su sve
    // konekcije zauzete — a Supavisor u transaction modu to ne podnosi:
    // konekcija se zaglavi zauvijek (u bazi: state=active, ClientRead) i
    // svaki upit koji dođe na nju visi. Provjereno na našoj bazi: 30
    // paralelnih upita s pipeliningom zaglave već u prvoj rundi, s ovim
    // prođu sve. Vidi github.com/porsager/postgres/issues/970.
    // Posljedica: sql.begin() NE radi s ovim — za transakcije koristi
    // transakcija() ispod.
    max_pipeline: 0,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  };
  // (max_pipeline postoji u postgres.js, ali ga nema u njegovim tipovima)
  const client = postgres(CONN, opcije);
  g.__miSql = client;
  return client;
}

/**
 * Transakcija: ili prođu svi upiti iz fn, ili nijedan (ROLLBACK).
 *
 * Umjesto sql.begin(), koji uz max_pipeline: 0 ne radi (postgres.js tada
 * preskoči rezervaciju konekcije za transakciju). Ovdje se konekcija
 * rezerviše ručno, pa BEGIN, svi upiti iz fn i COMMIT idu kroz istu
 * konekciju — isto što sql.begin() šalje bazi.
 */
export async function transakcija<T>(fn: (tx: postgres.ReservedSql) => Promise<T>): Promise<T> {
  const tx = await sql().reserve();
  try {
    await tx`BEGIN`;
    const rezultat = await fn(tx);
    await tx`COMMIT`;
    return rezultat;
  } catch (e) {
    await tx`ROLLBACK`.catch(() => {});
    throw e;
  } finally {
    tx.release();
  }
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId(prefix = "") {
  const raw = globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
