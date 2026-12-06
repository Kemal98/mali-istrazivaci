"use client";

import { createContext, useContext, useState, ReactNode } from "react";

// Drži KOLIČINU PO VARIJANTI (npr. "za dječaka"/"za djevojčicu") koju kupac
// bira u CmsCheckout (modal za narudžbu) — kupac može poručiti kombinaciju
// (npr. 1x za dječaka i 1x za djevojčicu u istoj narudžbi), ne samo jednu
// opciju. Ista mehanika kao BundleContext za pakete. {} = ništa izabrano.
type VariantState = {
  quantities: Record<string, number>;
  setQuantity: (id: string, qty: number) => void;
};

const VariantContext = createContext<VariantState | null>(null);

export function VariantProvider({ children }: { children: ReactNode }) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  function setQuantity(id: string, qty: number) {
    setQuantities((prev) => ({ ...prev, [id]: Math.max(0, qty) }));
  }
  return (
    <VariantContext.Provider value={{ quantities, setQuantity }}>
      {children}
    </VariantContext.Provider>
  );
}

export function useVariant() {
  const ctx = useContext(VariantContext);
  if (!ctx) throw new Error("useVariant mora biti unutar VariantProvider");
  return ctx;
}
