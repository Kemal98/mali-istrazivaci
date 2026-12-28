"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AkcijaProizvod } from "@/lib/akcije/types";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Korpa za akcijske stranice (/akcija/...). Živi samo tamo — obične
 * stranice proizvoda nemaju ovaj provider, pa im se ništa ne mijenja.
 * Pamti se u localStorage po akciji, da kupac koji ode na proizvod i
 * vrati se nazad ne izgubi šta je dodao.
 */

export interface KorpaStavka {
  key: string;
  productId: string;
  slug: string;
  naziv: string;
  slika: string;
  cijena: number;
  kolicina: number;
  varijanta: string;
  varijante: string[];
  trazitiGodine: boolean;
}

interface KorpaState {
  akcijaSlug: string;
  akcijaNaslov: string;
  stavke: KorpaStavka[];
  broj: number;
  zbir: number;
  dodaj: (p: AkcijaProizvod) => void;
  promijeniKolicinu: (key: string, kolicina: number) => void;
  promijeniVarijantu: (key: string, varijanta: string) => void;
  ukloni: (key: string) => void;
  isprazni: () => void;
  otvorena: boolean;
  setOtvorena: (v: boolean) => void;
  /** Naziv zadnjeg dodanog proizvoda — za kratku poruku "Dodano u korpu". */
  dodano: string;
  setDodano: (v: string) => void;
}

const Ctx = createContext<KorpaState | null>(null);
const ProizvodCtx = createContext<AkcijaProizvod | null>(null);

const kljuc = (productId: string, varijanta: string) => `${productId}|${varijanta}`;

export function KorpaProvider({
  akcijaSlug,
  akcijaNaslov,
  children,
}: {
  akcijaSlug: string;
  akcijaNaslov: string;
  children: ReactNode;
}) {
  const storageKey = `mi_korpa_${akcijaSlug}`;
  const [stavke, setStavke] = useState<KorpaStavka[]>([]);
  const [ucitano, setUcitano] = useState(false);
  const [otvorena, setOtvorena] = useState(false);
  const [dodano, setDodano] = useState("");

  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "[]");
      // localStorage se smije čitati tek nakon mounta (server ga nema —
      // čitanje u useState inicijalizatoru bi dalo hydration mismatch)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(raw)) setStavke(raw.filter((s) => s && s.productId && s.key));
    } catch {
      // privatni mod i sl. — korpa samo ne pamti između stranica
    }
    setUcitano(true);
  }, [storageKey]);

  useEffect(() => {
    if (!ucitano) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(stavke));
    } catch {}
  }, [stavke, ucitano, storageKey]);

  const dodaj = useCallback((p: AkcijaProizvod) => {
    const varijanta = p.varijante[0] ?? "";
    const key = kljuc(p.id, varijanta);
    setStavke((list) => {
      const postoji = list.find((s) => s.key === key);
      if (postoji) return list.map((s) => (s.key === key ? { ...s, kolicina: Math.min(50, s.kolicina + 1) } : s));
      return [
        ...list,
        {
          key,
          productId: p.id,
          slug: p.slug,
          naziv: p.naziv,
          slika: p.slika,
          cijena: p.cijena,
          kolicina: 1,
          varijanta,
          varijante: p.varijante,
          trazitiGodine: p.trazitiGodine,
        },
      ];
    });
    setDodano(p.naziv);
    if (window.fbq) {
      window.fbq("track", "AddToCart", {
        content_name: p.naziv,
        content_ids: [p.id],
        content_type: "product",
        value: p.cijena,
        currency: "BAM",
      });
    }
  }, []);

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
      const drugi = list.find((x) => x.key === novi);
      if (drugi) {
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

  const value = useMemo<KorpaState>(
    () => ({
      akcijaSlug,
      akcijaNaslov,
      stavke,
      broj: stavke.reduce((s, x) => s + x.kolicina, 0),
      zbir: Math.round(stavke.reduce((s, x) => s + x.cijena * x.kolicina, 0) * 100) / 100,
      dodaj,
      promijeniKolicinu,
      promijeniVarijantu,
      ukloni,
      isprazni,
      otvorena,
      setOtvorena,
      dodano,
      setDodano,
    }),
    [akcijaSlug, akcijaNaslov, stavke, dodaj, promijeniKolicinu, promijeniVarijantu, ukloni, isprazni, otvorena, dodano]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** null = nismo na akcijskoj stranici (obična stranica proizvoda). */
export function useKorpaOpciono(): KorpaState | null {
  return useContext(Ctx);
}

export function useKorpa(): KorpaState {
  const k = useContext(Ctx);
  if (!k) throw new Error("useKorpa mora biti unutar KorpaProvider");
  return k;
}

/** Proizvod čija je ovo stranica (unutar akcije) — dugmad "PORUČI" postaju "DODAJ U KORPU". */
export function KorpaProizvodProvider({ proizvod, children }: { proizvod: AkcijaProizvod; children: ReactNode }) {
  return <ProizvodCtx.Provider value={proizvod}>{children}</ProizvodCtx.Provider>;
}

export function useKorpaProizvod(): AkcijaProizvod | null {
  return useContext(ProizvodCtx);
}
