"use client";

import type { AnchorHTMLAttributes, ReactNode } from "react";
import { useBookCheckoutModal } from "./BookCheckoutModalContext";
import { useKorpaOpciono, useKorpaProizvod } from "./korpa/KorpaContext";

// Zajedničko dugme/link za sve "Naruči"/"Kupovina" pozive na stranici —
// otvara modal formu umjesto skrolanja na sekciju. Ostaje <a href="#naruci">
// (ne <button>) namjerno: PixelEvents.tsx globalno sluša klik na tačno taj
// selektor za InitiateCheckout, pa preventDefault ovdje ne dira to praćenje
// — event handler u PixelEvents.tsx je nezavisan i i dalje puca.
//
// Na AKCIJSKOJ stranici (/akcija/..., unutar KorpaProvider) isto dugme
// umjesto narudžbe DODAJE PROIZVOD U KORPU (ili otvara korpu — `uKorpi`
// "otvori", npr. ikonica korpe u headeru). Href je tad "#korpa", pa
// InitiateCheckout iz PixelEvents ne puca na svako dodavanje — korpa ga
// šalje sama kad se otvori. Obične stranice nemaju KorpaProvider i
// ponašaju se potpuno isto kao prije.
export default function BookOrderTrigger({
  children,
  uKorpi = "dodaj",
  korpaBroj = false,
  ...rest
}: {
  children: ReactNode;
  uKorpi?: "dodaj" | "otvori";
  /** Prikaži broj proizvoda u korpi (ikonica korpe u headeru). */
  korpaBroj?: boolean;
} & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { setOpen } = useBookCheckoutModal();
  const korpa = useKorpaOpciono();
  const proizvod = useKorpaProizvod();

  if (korpa) {
    const dodaje = uKorpi === "dodaj" && proizvod !== null;
    return (
      <a
        href="#korpa"
        {...rest}
        onClick={(e) => {
          e.preventDefault();
          if (dodaje && proizvod && !proizvod.rasprodano) korpa.dodaj(proizvod);
          else korpa.setOtvorena(true);
        }}
      >
        {dodaje ? (proizvod.rasprodano ? "RASPRODANO" : "DODAJ U KORPU") : children}
        {korpaBroj && korpa.broj > 0 ? (
          <span className="korpa-badge">{korpa.broj}</span>
        ) : null}
      </a>
    );
  }

  return (
    <a
      href="#naruci"
      {...rest}
      onClick={(e) => {
        e.preventDefault();
        setOpen(true);
      }}
    >
      {children}
    </a>
  );
}
