# Mali Istraživači — webshop

Webshop za dječije proizvode (29 aktivnih proizvoda, raste), prodaja pretežno preko Facebook/Instagram reklama, plaćanje pouzećem (cash-on-delivery). Jedan operater (vlasnik) vodi marketing, narudžbe i logistiku.

## Language

### Narudžbe i prodaja

**Narudžba**:
Jedan zapis nastao kad kupac popuni checkout formu — jedan proizvod, jedna količina, jedan kupac. Ide prvo u bazu (izvor istine), pa asinhrono u Google Sheet (legacy, za Meta CAPI).
_Avoid_: order, kupovina

**Ručna prodaja**:
Prodaja koju je vlasnik dogovorio preko Messenger/Viber/telefon (bez checkout forme) i sam je unio u admin, sa stvarnim datumom kad je prodaja dogovorena (ne datumom unosa). Zaseban zapis (`manual_sales`), ali ulazi u iste statistike/zaradu kao Narudžba.
_Avoid_: manual sale, brzi brojač (bez konteksta)

**Status narudžbe**:
Jedno od 7 stanja (Bosanski nazivi) koje prati put narudžbe od prijema do isporuke ili povrata/otkazivanja. Mijenja se ručno u adminu ili u bulk akciji.
_Avoid_: status, state

**Red za pakovanje**:
Sve narudžbe u statusu Nova/Potvrđena/Pakovanje (još nisu poslane), od najstarije ka najnovijoj. Prikazano na `/pakovanje/[token]` — javna ruta bez logina, vidi [ADR 0001](./docs/adr/0001-lista-za-pakovanje-bez-logina.md).
_Avoid_: pending orders, queue

### Proizvod

**Paket**:
Admin-definisana ponuda "N komada za X KM" na jednom proizvodu (npr. "3 komada za 65 KM") — kad je uključen, zamjenjuje običan birač količine u checkoutu; kupac bira JEDAN paket, ne kombinuje ih.
_Avoid_: bundle, ponuda (bez konteksta)

**Varijanta**:
Čisto tekstualna opcija na proizvodu (npr. "Za dječaka"/"Za djevojčicu", bez boje/cijene). Kupac u checkoutu bira KOLIČINU PO SVAKOJ varijanti i može ih kombinovati u istoj narudžbi (npr. 1+1) — izbor ide u napomenu narudžbe, ne utiče na cijenu ni zalihe.
_Avoid_: variant, opcija (bez konteksta — brka se sa Paket)

**Nacrt / Objavljeno**:
Svaki proizvod (i početna stranica) ima dva stanja: Nacrt (admin uređuje slobodno, javna stranica ga ne vidi) i Objavljeno (snimak koji kupac stvarno vidi). Dugme "Objavi" kopira Nacrt → Objavljeno u tom trenutku.
_Avoid_: draft/published (bez bosanskog), live (za Objavljeno)

### Novac

**Prihod**:
Vrijednost prodatih proizvoda (`subtotal`) bez dostave. Dostavu plaća kupac kuriru — vlasnik s njom nema veze, pa se NIKAD ne računa kao zarada. U nekim UI labelama piše "Vrijednost proizvoda" — isti pojam, samo duža fraza radi jasnosti pored iznosa koji uključuje dostavu.
_Avoid_: bruto, promet (kad se misli na prihod — promet može uključivati i dostavu, pa je dvosmisleno)

**Kurir naplati**:
Ukupan iznos koji kurir uzima od kupca pri dostavi (`total_price` = proizvod + dostava). Operativna cifra za kurira, nije prihod.
_Avoid_: ukupno, total (bez konteksta — mora biti jasno da uključuje dostavu)

**Nabavna cijena**:
Koliko je vlasnika koštao jedan komad proizvoda dobavljaču. Čuva se na `products.nabavna_cijena` (uređuje se u admin editoru proizvoda); kad postoji stvarna FIFO potrošnja iz Nabavke robe (`nabavke_partije`/`nabavke_potrosnja`), ta ima prioritet nad ovom procjenom. Zajedno s prihodom i troškom reklame daje **Zaradu**.
_Avoid_: cost, trošak robe

**Zarada**:
Prihod − Nabavna cijena − Reklame (− Ostali troškovi). Računa se "kao da je sve prodano" — sve narudžbe iz perioda OSIM Otkazano/Vraćeno, ne samo Isporučene — jer se trošak robe i reklame troši bez obzira na kasniji ishod.
_Avoid_: profit, dobit, dobit/gubitak
