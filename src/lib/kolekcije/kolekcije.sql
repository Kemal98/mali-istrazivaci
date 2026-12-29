-- ============================================================
-- PRODAJNE KOLEKCIJE — migracija (2026-12-28)
--
-- Samo DODAJE (kolona s praznom zadanom vrijednošću + nova tabela).
-- Ništa postojeće se ne mijenja ni ne briše; stare narudžbe dobiju
-- kolekcija = '' (= obična narudžba). Može se pokrenuti više puta.
--
-- Pokretanje: Supabase → SQL Editor → zalijepi cijeli fajl → Run.
--
-- Bez ove migracije kolekcije i korpa RADE (narudžbe se prave normalno,
-- naziv kolekcije je i u napomeni narudžbe) — samo "Statistika" kolekcije
-- nema brojanje posjeta/pregleda/dodavanja u korpu, a narudžbe po
-- kolekciji se tada prepoznaju po napomeni.
-- ============================================================

-- Kolekcija (slug) preko koje je stavka naručena. '' = obična narudžba.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS kolekcija text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_orders_kolekcija ON orders (kolekcija) WHERE kolekcija <> '';

-- Dnevni brojači događaja po kolekciji (posjeta, pregled proizvoda,
-- dodavanje u korpu, započet checkout). Samo brojevi — bez ikakvih
-- podataka o posjetiocu.
CREATE TABLE IF NOT EXISTS kolekcije_statistika (
  kolekcija  text    NOT NULL,
  dan        date    NOT NULL,
  dogadjaj   text    NOT NULL,
  broj       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (kolekcija, dan, dogadjaj)
);

-- Isto kao ostale tabele: pristup ISKLJUČIVO sa servera, browser nikad.
ALTER TABLE kolekcije_statistika ENABLE ROW LEVEL SECURITY;
