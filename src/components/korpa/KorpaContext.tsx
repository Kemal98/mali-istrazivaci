"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  doBesplatne,
  dostavaZa,
  ZADANE_POSTAVKE,
  type KolekcijaProizvod,
  type KorpaPostavke,
} from "@/lib/kolekcije/types";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * ZAJEDNIČKA korpa za prodajne kolekcije (/kolekcije/...). Jedna za cijeli
 * sajt (localStorage), pa ostaje nakon osvježavanja, prelaska na drugu
 * kolekciju, posjete pojedinačnom proizvodu i ponovnog dolaska. Svaka
 * stavka pamti iz koje je kolekcije (cijena u kolekciji može biti niža).
 *
 * Cijene u browseru su samo za prikaz — server ih uvijek ponovo izračuna
 * (vidi /api/korpa/provjera i lib/kolekcije/order.ts).
 *
 * Obične stranice proizvoda (PORUČI SADA) nemaju ovaj provider i ponašaju
 * se potpuno isto kao prije.
 */

export interface KorpaStavka {
  key: string;
  productId: string;
  kolekcija: string;
  slug: string;
  naziv: string;
  slika: string;
  cijena: number;
  redovna: number | null;
  kolicina: number;
  varijanta: string;
  varijante: string[];
  trazitiGodine: boolean;
  /** Postavi server pri provjeri — stavka se ne može naručiti (npr. akcija završena). */
  nedostupno?: string;
}

export type Korak = "korpa" | "checkout";
export type Dogadjaj = "posjeta" | "pregled" | "korpa" | "checkout";

export interface ServerProvjera {
  stavke: {
    key: string;
    productId: string;
    kolekcija: string;
    ok: boolean;
    razlog: string;
    naziv: string;
    cijena: number;
    redovna: number | null;
    varijanta: string;
  }[];
  postavke: KorpaPostavke;
}

interface KorpaState {
  kolekcija: { slug: string; naslov: string };
  /** Adresa stranice kolekcije — javna, ili admin pregled kad je `preview`. */
  adresa: string;
  preview: boolean;
  postavke: KorpaPostavke;
  preporuke: KolekcijaProizvod[];
  stavke: KorpaStavka[];
  broj: number;
  proizvodi: number;
  usteda: number;
  dostava: number;
  ukupno: number;
  doBesplatne: number | null;
  dodaj: (p: KolekcijaProizvod, kolicina?: number, varijanta?: string) => void;
  promijeniKolicinu: (key: string, kolicina: number) => void;
  promijeniVarijantu: (key: string, varijanta: string) => void;
  ukloni: (key: string) => void;
  isprazni: () => void;
  otvorena: boolean;
  korak: Korak;
  otvori: (korak?: Korak) => void;
  zatvori: () => void;
  setKorak: (k: Korak) => void;
  /** Naziv zadnjeg dodanog proizvoda — za kratku poruku "Dodano u korpu". */
  dodano: string;
  setDodano: (v: string) => void;
  /** Ponovo provjeri cijene/dostupnost na serveru (ili primijeni već dobijenu provjeru). */
  osvjezi: (provjera?: ServerProvjera) => Promise<void>;
  /** Brojač za statistiku kolekcije. */
  biljezi: (dogadjaj: Dogadjaj) => void;
}

export const KORPA_STORAGE_KEY = "mi_korpa_v2";
/** Admin pregled ima svoju, privremenu korpu (sessionStorage) — prava ostaje netaknuta. */
const PREGLED_STORAGE_KEY = "mi_korpa_pregled";
const Ctx = createContext<KorpaState | null>(null);
const ProizvodCtx = createContext<KolekcijaProizvod | null>(null);
const kljuc = (productId: string, varijanta: string) => `${productId}|${varijanta}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

function procitaj(raw: string | null): KorpaStavka[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v)
      ? v.filter((s) => s && typeof s.productId === "string" && typeof s.key === "string" && typeof s.kolekcija === "string")
      : [];
  } catch {
    return [];
  }
}

export function KorpaProvider({
  kolekcija,
  postavke: pocetnePostavke = ZADANE_POSTAVKE,
  preporuke = [],
  preview = false,
  adresa = `/kolekcije/${kolekcija.slug}`,
  children,
}: {
  kolekcija: { slug: string; naslov: string };
  postavke?: KorpaPostavke;
  preporuke?: KolekcijaProizvod[];
  /** Admin pregled nacrta — bez pixela, statistike i bez diranja prave korpe. */
  preview?: boolean;
  /** Kuda vode "Nazad" / "Nastavi kupovinu" i linkovi na proizvode. */
  adresa?: string;
  children: ReactNode;
}) {
  const [stavke, setStavke] = useState<KorpaStavka[]>([]);
  const [ucitano, setUcitano] = useState(false);
  const [otvorena, setOtvorena] = useState(false);
  const [korak, setKorak] = useState<Korak>("korpa");
  const [dodano, setDodano] = useState("");
  const [postavke, setPostavke] = useState(pocetnePostavke);
  const stavkeRef = useRef(stavke);
  useEffect(() => {
    stavkeRef.current = stavke;
  }, [stavke]);

  useEffect(() => {
    // localStorage se smije čitati tek nakon mounta (server ga nema —
    // čitanje u useState inicijalizatoru bi dalo hydration mismatch).
    // Admin pregled ne dira pravu korpu.
    let sacuvane: KorpaStavka[] = [];
    try {
      sacuvane = procitaj(
        preview ? sessionStorage.getItem(PREGLED_STORAGE_KEY) : localStorage.getItem(KORPA_STORAGE_KEY)
      );
    } catch {
      // privatni mod i sl. — korpa samo ne pamti između stranica
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStavke(sacuvane);
    setUcitano(true);
  }, [preview]);

  useEffect(() => {
    if (!ucitano) return;
    try {
      if (preview) sessionStorage.setItem(PREGLED_STORAGE_KEY, JSON.stringify(stavke));
      else localStorage.setItem(KORPA_STORAGE_KEY, JSON.stringify(stavke));
    } catch {}
  }, [stavke, ucitano, preview]);

  // druga kartica promijeni korpu → i ova se uskladi
  useEffect(() => {
    if (preview) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === KORPA_STORAGE_KEY) setStavke(procitaj(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [preview]);

  const biljezi = useCallback(
    (dogadjaj: Dogadjaj) => {
      if (preview) return;
      try {
        const body = JSON.stringify({ kolekcija: kolekcija.slug, dogadjaj });
        const poslano = navigator.sendBeacon?.("/api/kolekcije/dogadjaj", new Blob([body], { type: "application/json" }));
        if (!poslano) fetch("/api/kolekcije/dogadjaj", { method: "POST", body, keepalive: true }).catch(() => {});
      } catch {}
    },
    [kolekcija.slug, preview]
  );

  const dodaj = useCallback(
    (p: KolekcijaProizvod, kolicina = 1, varijanta?: string) => {
      if (p.rasprodano) return;
      const v = p.varijante.length ? (varijanta && p.varijante.includes(varijanta) ? varijanta : p.varijante[0]) : "";
      const key = kljuc(p.id, v);
      const q = Math.max(1, Math.min(50, Math.trunc(kolicina) || 1));
      setStavke((list) => {
        if (list.some((s) => s.key === key))
          return list.map((s) =>
            s.key === key
              ? {
                  ...s,
                  kolicina: Math.min(50, s.kolicina + q),
                  cijena: p.cijena,
                  redovna: p.redovna,
                  kolekcija: kolekcija.slug,
                  nedostupno: undefined,
                }
              : s
          );
        return [
          ...list,
          {
            key,
            productId: p.id,
            kolekcija: kolekcija.slug,
            slug: p.slug,
            naziv: p.naziv,
            slika: p.slika,
            cijena: p.cijena,
            redovna: p.redovna,
            kolicina: q,
            varijanta: v,
            varijante: p.varijante,
            trazitiGodine: p.trazitiGodine,
          },
        ];
      });
      setDodano(p.naziv);
      if (!preview && window.fbq) {
        window.fbq("track", "AddToCart", {
          content_name: p.naziv,
          content_ids: [p.id],
          content_type: "product",
          contents: [{ id: p.id, quantity: q, item_price: p.cijena }],
          value: r2(p.cijena * q),
          currency: "BAM",
        });
      }
      biljezi("korpa");
    },
    [kolekcija.slug, preview, biljezi]
  );

  const promijeniKolicinu = useCallback((key: string, kolicina: number) => {
    setStavke((list) =>
      kolicina < 1
        ? list.filter((s) => s.key !== key)
        : list.map((s) => (s.key === key ? { ...s, kolicina: Math.min(50, kolicina) } : s))
    );
  }, []);

  const promijeniVarijantu = useCallback((key: string, varijanta: string) => {
    setStavke((list) => {
      const s = list.find((x) => x.key === key);
      if (!s) return list;
      const novi = kljuc(s.productId, varijanta);
      if (list.some((x) => x.key === novi)) {
        // ista varijanta već postoji — spoji količine
        return list
          .filter((x) => x.key !== key)
          .map((x) => (x.key === novi ? { ...x, kolicina: Math.min(50, x.kolicina + s.kolicina) } : x));
      }
      return list.map((x) => (x.key === key ? { ...x, key: novi, varijanta } : x));
    });
  }, []);

  const ukloni = useCallback((key: string) => setStavke((l) => l.filter((s) => s.key !== key)), []);
  const isprazni = useCallback(() => setStavke([]), []);

  const primijeni = useCallback((p: ServerProvjera) => {
    setPostavke(p.postavke);
    setStavke((list) =>
      list.map((s, i) => {
        const x = p.stavke[i];
        if (!x || x.productId !== s.productId) return s;
        return x.ok
          ? { ...s, naziv: x.naziv, cijena: x.cijena, redovna: x.redovna, nedostupno: undefined }
          : { ...s, nedostupno: x.razlog || "Nije dostupno." };
      })
    );
  }, []);

  const osvjezi = useCallback(
    async (gotova?: ServerProvjera) => {
      if (gotova) return primijeni(gotova);
      // Pregled nacrta: server bi sve proglasio nedostupnim (kolekcija još
      // nije aktivna), a cijene u pregledu ionako dolaze svježe sa stranice.
      if (preview) return;
      const list = stavkeRef.current;
      if (!list.length) return;
      try {
        const res = await fetch("/api/korpa/provjera", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            stavke: list.map((s) => ({
              productId: s.productId,
              kolekcija: s.kolekcija,
              kolicina: s.kolicina,
              varijanta: s.varijanta,
            })),
          }),
        });
        if (res.ok) primijeni((await res.json()) as ServerProvjera);
      } catch {}
    },
    [primijeni, preview]
  );

  // jednom nakon učitavanja: stvarne cijene i dostupnost (admin je možda nešto promijenio)
  const provjereno = useRef(false);
  useEffect(() => {
    if (!ucitano || provjereno.current || !stavke.length) return;
    provjereno.current = true;
    void osvjezi();
  }, [ucitano, stavke.length, osvjezi]);

  const otvori = useCallback(
    (k: Korak = "korpa") => {
      setKorak(k);
      setOtvorena(true);
      void osvjezi();
    },
    [osvjezi]
  );
  const zatvori = useCallback(() => setOtvorena(false), []);

  const value = useMemo<KorpaState>(() => {
    const aktivne = stavke.filter((s) => !s.nedostupno);
    const proizvodi = r2(aktivne.reduce((s, x) => s + x.cijena * x.kolicina, 0));
    const usteda = r2(aktivne.reduce((s, x) => s + (x.redovna ? (x.redovna - x.cijena) * x.kolicina : 0), 0));
    const dostava = aktivne.length ? dostavaZa(proizvodi, postavke) : 0;
    return {
      kolekcija,
      adresa,
      preview,
      postavke,
      preporuke,
      stavke,
      broj: aktivne.reduce((s, x) => s + x.kolicina, 0),
      proizvodi,
      usteda,
      dostava,
      ukupno: r2(proizvodi + dostava),
      doBesplatne: doBesplatne(proizvodi, postavke),
      dodaj,
      promijeniKolicinu,
      promijeniVarijantu,
      ukloni,
      isprazni,
      otvorena,
      korak,
      otvori,
      zatvori,
      setKorak,
      dodano,
      setDodano,
      osvjezi,
      biljezi,
    };
  }, [
    kolekcija,
    adresa,
    preview,
    postavke,
    preporuke,
    stavke,
    dodaj,
    promijeniKolicinu,
    promijeniVarijantu,
    ukloni,
    isprazni,
    otvorena,
    korak,
    otvori,
    zatvori,
    dodano,
    osvjezi,
    biljezi,
  ]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** null = nismo na stranici kolekcije (obična stranica proizvoda). */
export function useKorpaOpciono(): KorpaState | null {
  return useContext(Ctx);
}

export function useKorpa(): KorpaState {
  const k = useContext(Ctx);
  if (!k) throw new Error("useKorpa mora biti unutar KorpaProvider");
  return k;
}

/** Proizvod čija je ovo stranica (unutar kolekcije) — dugmad "PORUČI" postaju "DODAJ U KORPU". */
export function KorpaProizvodProvider({ proizvod, children }: { proizvod: KolekcijaProizvod; children: ReactNode }) {
  return <ProizvodCtx.Provider value={proizvod}>{children}</ProizvodCtx.Provider>;
}

export function useKorpaProizvod(): KolekcijaProizvod | null {
  return useContext(ProizvodCtx);
}
