/**
 * event_id za Purchase — ISTI u browseru (fbq na /hvala) i na serveru
 * (Conversions API), da Meta jednu kupovinu ne broji dvaput. Izveden iz
 * idempotency ključa narudžbe, pa i retry istog pokušaja daje isti ID.
 */
export function purchaseEventId(idempotencyKey: string): string {
  return `pur_${idempotencyKey}`.slice(0, 100);
}
