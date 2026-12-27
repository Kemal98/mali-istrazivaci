# CHATGPT_PRODUCT_IMPORT

Format za uvoz prodajne stranice proizvoda u admin panel Mali Istraživači
(Proizvodi → **🤖 UVEZI IZ CHATGPT-A**).

ChatGPT piše **sadržaj i redoslijed**. Izgled (fontovi, boje, dugmad, mobilni
prikaz, forma za narudžbu) određuje shop, pa ChatGPT ne piše CSS, HTML ni
JavaScript.

Tok rada:

1. Pošalješ ChatGPT-u linkove stranih prodavnica + cijenu (+ po želji svoju fotografiju).
2. ChatGPT vrati jedan JSON po ovom formatu.
3. Admin → Proizvodi → **🤖 UVEZI IZ CHATGPT-A** → zalijepiš → **UVEZI SADRŽAJ**.
4. Nastaje **nacrt** sa svim sekcijama tim redom. Ne objavljuje se sam.
5. Ubaciš slike/GIF/video tamo gdje stoje žute 💡 napomene.
6. Provjeriš cijenu i pakete (tab Paketi), klikneš **PREVIEW**, pa **OBJAVI**.

---

## 1. Tačan format

Odgovor je **jedan JSON objekat**, ništa drugo:

```json
{
  "naziv": "…",
  "hero": { "naslov": "…", "podnaslov": "…" },
  "cijena": 29,
  "sekcije": [
    { "vrsta": "…", "…": "…" }
  ]
}
```

Pravila JSON-a:
- Samo dvostruki navodnici `"`, bez komentara, bez zareza iza zadnje stavke.
- Brojevi (cijene, količine) su brojevi, a ne tekst: `29`, ne `"29 KM"`.
- Novi red unutar teksta piše se kao `\n`.
- Ako ChatGPT doda ```` ```json ```` ograde ili rečenicu prije/poslije, uvoz to sam očisti, ali najbolje je da vrati samo JSON.

## 2. Sva podržana polja (vrh objekta)

| Polje | Obavezno | Tip | Šta je |
|---|---|---|---|
| `naziv` | **da** | tekst | Interni i javni naziv proizvoda (od njega nastaje i link, npr. `montessori-putna-torbica`). |
| `hero` | **da** | objekat | Prvi ekran: naslov, podnaslov, dugme, opisi hero slika. Vidi ispod. |
| `sekcije` | **da** | lista | Sve sekcije stranice, **redom odozgo prema dole**. Najmanje 1. |
| `cijena` | ne (preporučeno) | broj | Cijena u KM. Ako je nema, uvoz prolazi, ali uz upozorenje. |
| `staraCijena` | ne | broj ili `null` | Precrtana cijena. Mora biti veća od `cijena`. |
| `paketi` | ne | lista | Izbor paketa (1 kom / 2 kom …). Vidi tačku 7. |
| `badge` | ne | tekst | Mala oznaka pored cijene, npr. `"NOVO"`, `"AKCIJA"`. Do 30 znakova. |
| `kategorija` | ne | tekst | Slobodna interna kategorija, npr. `"Montessori"`. |
| `shopKategorija` | ne | tekst | Kategorija na početnoj: `bebe`, `djevojcice`, `djecaci`, `edukativno`, `kreativno`. Druga vrijednost se ignoriše. |
| `metaOpis` | ne | tekst | Google opis (SEO), do ~160 znakova. |
| `provjeri` | ne | lista tekstova | Podaci koje ChatGPT **nije mogao potvrditi**. Admin ih vidi kao ⚠️ napomene na vrhu sadržaja. |

### `hero`

| Polje | Obavezno | Šta je |
|---|---|---|
| `naslov` | **da** | Glavni prodajni naslov (H1). Do ~60 znakova. |
| `podnaslov` | ne | Drugi red naslova, istim velikim slovima. **Kratko**, do ~40 znakova. |
| `dugme` | ne | Tekst glavnog dugmeta. Zadano `PORUČI SADA`. |
| `dugmeDolje` | ne | Tekst dugmeta koje se na mobitelu drži pri dnu ekrana dok kupac skrola. Do 40 znakova. |
| `glavnaSlika` | ne | `{ "opis": "…", "referenca": "…" }`: koja fotografija ide kao glavna. |
| `galerija` | ne | Lista `{ "opis": "…", "referenca": "…" }`: male slike ispod glavne, tim redom (5–7 komada). |

Hero slike se ubacuju ručno u tabu **Hero**. Njihovi opisi se nakon uvoza
pokažu u prozoru i ostanu kao skriveni 💡 podsjetnici na vrhu taba
**Sadržaj stranice**. Kupac ih ne vidi. Kad ubaciš sliku, obriši podsjetnik.

Ispod glavnog dugmeta shop **sam** prikaže dostavu, plaćanje pouzećem i
garanciju (iz Globalnih postavki). Forma za narudžbu je **uvijek** na dnu
stranice. Ni jedno ni drugo ne treba pisati u JSON.

## 3. Sve podržane vrste sekcija

Svaka sekcija ima `"vrsta"` i polja te vrste. Svaka sekcija može imati i
`"provjeri": "…"` (vidi tačku 4).

| `vrsta` | Polja | Na stranici |
|---|---|---|
| `naslov` | `tekst`*, `velicina` (`S`/`M`/`L`/`XL`, zadano `L`) | Samostalan naslov sekcije. |
| `tekst` | `tekst`*, `bold` (true/false) | Običan pasus. `bold: true` podebljava cijeli pasus. |
| `naslov_tekst` | `naslov`, `tekst` (bar jedno)* | Naslov + tekst ispod. |
| `slika` | `opis`, `referenca`, `alt`, `potpis` | Mjesto za fotografiju. |
| `gif` | `opis`, `referenca`, `alt` | Mjesto za GIF (kratka animacija proizvoda u akciji). |
| `video` | `opis`, `referenca` | Mjesto za video (pušta se sam, bez zvuka, u petlji). |
| `slika_tekst` | `naslov`, `tekst`, `opis`, `referenca`, `raspored` | Fotografija + naslov + tekst. `raspored`: `slika-gore` (zadano), `tekst-gore`, `slika-lijevo`, `slika-desno`. |
| `galerija` | `stavke`*: lista `{ "opis", "referenca" }` | Više fotografija zaredom. Svaka postaje svoje mjesto za sliku. |
| `benefiti` | `naslov`, `stavke`*: lista tekstova | Lista prednosti s kvačicama. |
| `koraci` | `naslov`, `stavke`*: lista tekstova | Numerisani koraci (1, 2, 3). |
| `u_kutiji` | `naslov`, `stavke`*: lista tekstova, `napomena` | Sadržaj paketa („Šta stiže u kutiji“). `napomena`: šta NIJE uključeno i upozorenja. |
| `isticanja` | `naslov`, `stavke`*: lista `{ "naslov", "tekst" }` | Kartice s kratkim naslovom i rečenicom. |
| `trust` | `naslov`, `stavke`, `oznaka` | Sigurna kupovina (pouzeće, dostava, povrat). Bez polja dobija standardni tekst. |
| `cta` | `naslov`, `tekst`, `dugme` | Narandžasta traka s **pravim dugmetom za narudžbu**. Koristi se usred stranice i kao **završna ponuda** na kraju. |
| `recenzije` | `naslov` | Mjesto za recenzije. Prikazuju se samo stvarne recenzije iz taba Recenzije. |
| `social_proof` | `tekst`*, `linija2` | Traka „Preko 500 zadovoljnih porodica ⭐⭐⭐⭐⭐“. **Samo stvarni brojevi.** |
| `faq` | `naslov`, `stavke`*: lista `{ "pitanje", "odgovor" }` | Česta pitanja (harmonika). |
| `divider` | — | Tanka linija između sekcija. |
| `spacer` | `velicina` (`S`/`M`/`L`) | Prazan razmak. |

`*` = obavezno za tu vrstu. Ako fali, uvoz javi tačno koja sekcija i koje polje.

Broj sekcija je slobodan: 4, 8, 12 ili više. Redoslijed u listi je
redoslijed na stranici. Nakon uvoza u adminu možeš mijenjati tekstove,
dodavati i brisati sekcije i premještati ih (strelice ili prevlačenje).

**Raspored na desktopu:** sekcije koje stoje odmah iza hero dijela, a vrste
su `tekst`, `naslov`, `naslov_tekst`, `slika`, `gif` ili `slika_tekst` (gore/dolje),
idu u desnu kolonu pored glavne slike. Prva sekcija koja nije od tih vrsta
(npr. `benefiti`) počinje dio stranice preko cijele širine. Na mobitelu je
sve u jednoj koloni, tim redom.

## 4. Obavezna i opcionalna polja: šta se dešava

- **Greška** (uvoz se ne izvrši, tekst ostaje u polju da ga ispraviš): nema `naziv`,
  nema `hero` ili `hero.naslov`, nema `sekcije`, nepoznata `vrsta`, obavezno
  polje vrste fali, cijena nije broj, paket bez naziva, količine ili cijene, pokvaren JSON.
- **Upozorenje** (uvoz prođe, a nakon uvoza vidiš listu „pogledaj ovo“): nema cijene,
  stara cijena nije veća od nove, slika bez opisa, nepoznat `raspored`,
  nepoznata `shopKategorija`, više paketa označenih kao istaknut.
- **Za provjeru:** sve što ChatGPT nije mogao potvrditi iz izvora (uzrast,
  materijal, dimenzije, certifikat) stavlja u `provjeri`:
  - na vrhu: `"provjeri": ["Uzrast 2+ nije naveden na stranici, procjena."]`
  - na sekciji: `{ "vrsta": "u_kutiji", …, "provjeri": "Broj dijelova se razlikuje između prodavnica." }`

  To postaje ⚠️ PROVJERI napomena u adminu. Kupac je nikad ne vidi.

## 5. Pravila formatiranja teksta

Formatiranje radi u poljima `tekst` i `naslov` kod vrsta `tekst`, `naslov`,
`naslov_tekst`, `slika_tekst`, u `tekst` kod `isticanja` i u `odgovor` kod `faq`:

| Pišeš | Dobiješ |
|---|---|
| `**riječ**` | **podebljano** (samo važni dijelovi, ne cijela rečenica) |
| `__riječ__` | *kurziv* |
| `++riječ++` | veći tekst |
| `--riječ--` | manji tekst |
| `\n` | novi red |
| red koji počinje s `- ` | stavka liste |

U listama (`stavke` kod `benefiti`, `koraci`, `u_kutiji`, `trust`) i u svim
naslovima lista formatiranje **ne radi**. Tamo piši običan tekst (`**` se
automatski briše).

Pravila pisanja (ista kao do sada):
- Bosanski jezik, ijekavica, toplo i jednostavno, kao roditelj roditelju.
- Kratke, udarne rečenice. Jedna misao po rečenici.
- Konkretno: mjere, materijali, brojevi. Bez praznih pridjeva („vrhunski“, „revolucionarni“).
- Naslovi sekcija kao slogan, ne kao etiketa: „Kad dijete traži da mu smisliš igru“, ne „Problem roditelja“.
- Ništa ne izmišljaj. Što nije u izvoru, izostavi ili stavi u `provjeri`.
- Bez medicinskih tvrdnji, bez zastrašivanja, bez lažne hitnosti („ostalo još 3 komada“).

## 6. Fotografije, GIF-ovi i video

ChatGPT ne šalje i ne generiše slike. Za svako mjesto napiše **instrukciju**:

```json
{ "vrsta": "slika",
  "opis": "Dijete sjedi u automobilu i igra se otvorenom Montessori torbicom.",
  "referenca": "Toddla — 4. fotografija u galeriji" }
```

- `opis`: šta se vidi na kadru (ko, šta radi, gdje, izbliza/izdaleka). Za GIF dodaj trajanje (3–5 s).
- `referenca`: link ili pozicija fotografije u stranoj prodavnici. Može i tekst („Toddla — video na dnu stranice“).
- `alt`: (opcionalno) kratak opis slike za Google i čitače ekrana.

U adminu se na tom mjestu vidi žuta napomena **📸 SLIKA / 📸 GIF / 🎬 VIDEO: opis ·
Referenca: …** i dugme za upload. Kad otvoriš blok (UREDI) i ubaciš fajl, vidiš
pregled. Napomena je samo za tebe: **kupac je nikad ne vidi**. Prazno mjesto
za sliku se kupcu ne prikazuje (stranica ne pokazuje prazan okvir).

Vrste: `slika` (fotografija), `gif` (animacija), `video` (mp4), `slika_tekst`
(fotografija uz naslov i tekst), `galerija` (više fotografija zaredom),
`hero.glavnaSlika` i `hero.galerija` (prvi ekran).

## 7. Cijene i paketi

```json
"cijena": 39,
"staraCijena": 59,
"paketi": [
  { "naziv": "1 torbica",  "kolicina": 1, "cijena": 39, "staraCijena": 59,  "oznaka": "",               "istaknut": true },
  { "naziv": "2 torbice",  "kolicina": 2, "cijena": 69, "staraCijena": 118, "oznaka": "NAJPOPULARNIJE", "istaknut": false }
]
```

- `cijena` / `staraCijena`: osnovna cijena i precrtana cijena, u KM.
- `paketi` (opcionalno): izbor koji kupac bira iznad dugmeta.
  - `naziv`*: kako se paket zove na stranici.
  - `kolicina`*: koliko **prodajnih jedinica** paket sadrži (cijeli broj ≥ 1). Ako se proizvod prodaje kao „1 set“, paket „2 seta“ ima `kolicina: 2`, a ne broj komada u setu. Po tome se razdužuju zalihe.
  - `cijena`*: ukupna cijena paketa u KM.
  - `staraCijena`: precrtana cijena paketa ili `null`.
  - `oznaka`: npr. `"NAJPOPULARNIJE"`, `"NAJBOLJA PONUDA"` ili `""`.
  - `istaknut`: tačno **jedan** paket `true` (unaprijed označen). Ako nijedan ili više, uvoz označi prvi.
- Paketi se uvezu **ugašeni**. Uključiš ih ručno u tabu Paketi nakon pregleda.
- Ako `paketi` izostanu, a `cijena` postoji, shop sam predloži 1/2/3 komada (−10% / −21% po komadu), isto ugašeno.

## 8. Dugmad za naručivanje

- **Glavno dugme** je uvijek u hero dijelu. Tekst: `hero.dugme`.
- **Dugme pri dnu ekrana na mobitelu**: `hero.dugmeDolje`.
- **Dodatno dugme bilo gdje na stranici**: sekcija `cta`. Može ih biti više:

```json
{ "vrsta": "cta", "naslov": "Sljedeće putovanje neka bude mirno",
  "tekst": "Plaćaš tek kad paket stigne.", "dugme": "PORUČI TORBICU" }
```

Svako dugme otvara istu formu za narudžbu (isti checkout i isto praćenje
konverzija). Preporuka: jedan `cta` otprilike na sredini i jedan kao **zadnja
sekcija** (završna ponuda).

## 9. Kompletan primjer (sve vrste sekcija)

Ovaj primjer je testiran: uvezen je u admin i provjeren na mobitelu i desktopu.

```json
{
  "naziv": "Montessori putna torbica",
  "kategorija": "Montessori",
  "shopKategorija": "edukativno",
  "badge": "NOVO",
  "metaOpis": "Montessori putna torbica sa 8 aktivnosti — dijete se mirno igra u autu, avionu i restoranu. Plaćanje pouzećem, dostava širom BiH.",
  "cijena": 39,
  "staraCijena": 59,
  "provjeri": [
    "Uzrast 2+ godine preuzet je sa stranice Toddla — potvrdi kod dobavljača."
  ],
  "hero": {
    "naslov": "Montessori putna torbica za mirno putovanje",
    "podnaslov": "8 aktivnosti u jednoj torbici, za 2–5 godina",
    "dugme": "PORUČI SADA",
    "dugmeDolje": "Poruči torbicu",
    "glavnaSlika": {
      "opis": "Dijete sjedi u autosjedalici i igra se otvorenom torbicom na krilu.",
      "referenca": "Toddla — 4. fotografija u galeriji"
    },
    "galerija": [
      { "opis": "Torbica zatvorena, vidi se ručka i veličina u odnosu na dječiju ruku.", "referenca": "Toddla — 1. fotografija" },
      { "opis": "Torbica otvorena, sve 8 aktivnosti poredane jedna do druge.", "referenca": "Toddla — 2. fotografija" },
      { "opis": "Izbliza: dijete zakopčava dugme na aktivnosti s dugmićima." }
    ]
  },
  "paketi": [
    { "naziv": "1 torbica", "kolicina": 1, "cijena": 39, "staraCijena": 59, "oznaka": "", "istaknut": true },
    { "naziv": "2 torbice", "kolicina": 2, "cijena": 69, "staraCijena": 118, "oznaka": "NAJPOPULARNIJE", "istaknut": false }
  ],
  "sekcije": [
    {
      "vrsta": "tekst",
      "tekst": "Duga vožnja, a dijete **mirno sjedi i igra se** — bez telefona i bez plakanja."
    },
    {
      "vrsta": "social_proof",
      "tekst": "Preko 500 zadovoljnih porodica",
      "linija2": "prosječna ocjena 4.8/5"
    },
    {
      "vrsta": "naslov_tekst",
      "naslov": "Kad „jesmo li stigli?“ krene već nakon 10 minuta",
      "tekst": "Svaki roditelj zna taj trenutak. Telefon pomogne na pet minuta, a onda opet nervoza.\nOva torbica ima **8 aktivnosti** koje dijete rješava samo, svojim rukama."
    },
    {
      "vrsta": "gif",
      "opis": "Dijete otvara čičak, vadi aktivnost i zakopčava dugme — 3 do 5 sekundi.",
      "referenca": "Toddla — video na dnu stranice"
    },
    {
      "vrsta": "naslov",
      "tekst": "ŠTA SVE DIJETE VJEŽBA",
      "velicina": "M"
    },
    {
      "vrsta": "benefiti",
      "naslov": "Uči dok se igra",
      "stavke": [
        "Zakopčavanje dugmadi i patentnog zatvarača",
        "Vezanje pertle na velikim rupicama",
        "Prepoznavanje boja i oblika",
        "Strpljenje i koncentraciju — bez ekrana"
      ]
    },
    {
      "vrsta": "slika_tekst",
      "raspored": "slika-lijevo",
      "naslov": "Stane u svaku torbu",
      "tekst": "Dimenzije **30 × 22 cm**, teži manje od pola kilograma. Ručka da je dijete samo nosi.",
      "opis": "Torbica stoji u ženskoj torbi ili rancu, vidi se da zauzima malo mjesta.",
      "referenca": "Toddla — 6. fotografija"
    },
    {
      "vrsta": "koraci",
      "naslov": "Kako se koristi",
      "stavke": [
        "Otvori torbicu i stavi je djetetu na krilo",
        "Dijete bira aktivnost koju želi",
        "Kad završi, sve se zatvori čičkom i spremi"
      ]
    },
    {
      "vrsta": "galerija",
      "stavke": [
        { "opis": "Aktivnost s pertlama izbliza." },
        { "opis": "Aktivnost s oblicima i bojama izbliza.", "referenca": "Toddla — 8. fotografija" }
      ]
    },
    {
      "vrsta": "isticanja",
      "naslov": "Zašto je roditelji vole",
      "stavke": [
        { "naslov": "Bez ekrana", "tekst": "Dijete je zaposleno rukama, ne telefonom." },
        { "naslov": "Bez nereda", "tekst": "Ništa ne ispada, sve je prišiveno." },
        { "naslov": "Pere se", "tekst": "Na ruke, u mlakoj vodi." }
      ]
    },
    {
      "vrsta": "video",
      "opis": "Kratak video: roditelj u restoranu, dijete se 20 sekundi mirno igra torbicom.",
      "provjeri": "Ako nemaš ovakav video, obriši ovaj blok."
    },
    {
      "vrsta": "u_kutiji",
      "naslov": "Šta stiže u paketu?",
      "stavke": ["1x Montessori putna torbica", "8 aktivnosti (prišivene)"],
      "napomena": "Sadrži sitne dijelove — igra uz nadzor odrasle osobe."
    },
    {
      "vrsta": "trust",
      "naslov": "100% SIGURNA KUPOVINA",
      "stavke": ["Plaćanje pouzećem", "Dostava širom BiH za 1–3 dana"],
      "oznaka": "🛡️ 14 dana garancije za povrat"
    },
    { "vrsta": "divider" },
    {
      "vrsta": "recenzije",
      "naslov": "Roditelji koji su već kupili kod nas ♥️"
    },
    {
      "vrsta": "faq",
      "stavke": [
        { "pitanje": "Za koji uzrast je torbica?", "odgovor": "Za djecu od 2 do 5 godina." },
        { "pitanje": "Može li se prati?", "odgovor": "Da, na ruke u mlakoj vodi." }
      ]
    },
    { "vrsta": "spacer", "velicina": "S" },
    {
      "vrsta": "cta",
      "naslov": "Sljedeće putovanje neka bude mirno",
      "tekst": "Plaćaš tek kad paket stigne.",
      "dugme": "PORUČI TORBICU"
    }
  ]
}
```

## 10. Prompt za ChatGPT

Pošalji ovo ChatGPT-u jednom (ili ga stavi u Custom Instructions / Project instructions),
a onda mu za svaki proizvod šalji samo linkove i cijenu.

````text
Od sada mi za svaki proizvod praviš prodajnu stranicu za online shop Mali Istraživači
(BiH, roditelji, kupci dolaze s Facebook/Instagram oglasa na mobitelu, plaćaju pouzećem).

Ja ti šaljem: linkove stranih prodavnica, cijenu (i ponekad svoju fotografiju).
Ti vraćaš SAMO jedan JSON objekat, bez ikakvog teksta prije ili poslije, u formatu ispod.
Bez CSS-a, HTML-a i JavaScripta: izgled određuje moj shop, ti određuješ sadržaj i redoslijed.

PRAVILA PISANJA
- Bosanski jezik, ijekavica, toplo i jednostavno, kao roditelj roditelju.
- Kratke, udarne rečenice. Jedna misao po rečenici.
- Konkretno: mjere, materijali, brojevi. Bez praznih pridjeva ("vrhunski", "revolucionarni", "najbolji").
- Naslovi sekcija kao slogan, ne kao etiketa.
- Test: ako bi rečenica mogla stajati na tuđem proizvodu, prepiši je.
- Ništa ne izmišljaj. Što ne možeš potvrditi iz izvora, izostavi ili upiši u "provjeri".
- Bez medicinskih tvrdnji, bez zastrašivanja, bez lažne hitnosti.
- Dostavu, plaćanje pouzećem i formu za narudžbu shop prikazuje sam. Ne piši ih kao posebne sekcije,
  osim jedne "trust" sekcije ako ima smisla.
- Ne koristi "faq" osim ako ga tražim.
- "social_proof" i brojeve kupaca/ocjena koristi samo ako ti dam stvarne brojeve.

FORMAT (JSON, dvostruki navodnici, bez komentara, brojevi kao brojevi, novi red u tekstu = \n)
{
  "naziv": "naziv proizvoda",
  "shopKategorija": "bebe | djevojcice | djecaci | edukativno | kreativno",
  "badge": "kratka oznaka ili prazno",
  "metaOpis": "Google opis do 160 znakova",
  "cijena": broj u KM,
  "staraCijena": broj ili null,
  "provjeri": ["podatak koji nisi mogao potvrditi"],
  "hero": {
    "naslov": "glavni prodajni naslov, do 60 znakova",
    "podnaslov": "drugi red naslova, do 40 znakova",
    "dugme": "PORUČI SADA",
    "dugmeDolje": "kratak tekst dugmeta pri dnu ekrana",
    "glavnaSlika": { "opis": "šta se vidi na kadru", "referenca": "link ili pozicija slike u izvoru" },
    "galerija": [ { "opis": "...", "referenca": "..." } ]   (5-7 slika)
  },
  "paketi": [
    { "naziv": "1 komad", "kolicina": 1, "cijena": broj, "staraCijena": broj ili null, "oznaka": "", "istaknut": true }
  ],
  "sekcije": [ ... redom kako idu na stranici ... ]
}

VRSTE SEKCIJA ("vrsta" i njena polja)
- naslov: tekst, velicina (S/M/L/XL)
- tekst: tekst, bold (true/false)
- naslov_tekst: naslov, tekst
- slika: opis, referenca, alt
- gif: opis (sa trajanjem 3-5 s), referenca
- video: opis, referenca
- slika_tekst: naslov, tekst, opis, referenca, raspored (slika-gore | tekst-gore | slika-lijevo | slika-desno)
- galerija: stavke: [ { opis, referenca } ]
- benefiti: naslov, stavke: [tekst]          (lista prednosti)
- koraci: naslov, stavke: [tekst]            (kako se koristi, 3 koraka)
- u_kutiji: naslov, stavke: [tekst], napomena (šta nije uključeno, upozorenja)
- isticanja: naslov, stavke: [ { naslov, tekst } ]
- trust: naslov, stavke: [tekst], oznaka
- cta: naslov, tekst, dugme                   (pravo dugme za narudžbu, završna ponuda)
- recenzije: naslov                           (prikazuju se samo stvarne recenzije)
- social_proof: tekst, linija2
- faq: stavke: [ { pitanje, odgovor } ]
- divider
- spacer: velicina (S/M/L)
Svaka sekcija može imati i "provjeri": "šta treba provjeriti".

FORMATIRANJE TEKSTA (samo u poljima tekst/naslov kod naslov, tekst, naslov_tekst, slika_tekst,
u tekstu isticanja i odgovoru faq):
**podebljano** samo za važne dijelove, __kurziv__, \n za novi red.
U listama (stavke) i naslovima lista piši običan tekst, bez **.

SLIKE
Ne šalješ slike. Za svako mjesto napišeš "opis" (šta se vidi na kadru: ko, šta radi, gdje, izbliza
ili izdaleka) i "referenca" (link ili koja je po redu fotografija/video u kojoj prodavnici).
Svaka 2-3 tekstualne sekcije neka ima sliku ili GIF.

PAKETI
"kolicina" = broj prodajnih jedinica u paketu (cijeli broj). Tačno jedan paket ima "istaknut": true.
Ako ti ne dam cijene paketa, izostavi "paketi".

PREPORUČENI TOK STRANICE (prilagodi proizvodu, broj sekcija je slobodan)
1. tekst: glavni ishod u jednoj rečenici
2. naslov_tekst: problem roditelja i kako ga proizvod rješava
3. gif: proizvod u akciji
4. benefiti: 3-5 konkretnih koristi
5. slika_tekst ili naslov_tekst + slika: kako se igra / šta dijete razvija
6. koraci: kako se koristi
7. cta: dugme na sredini
8. u_kutiji: šta stiže u paketu
9. trust
10. recenzije
11. cta: završna ponuda (uvijek zadnja)

Kad ti pošaljem linkove, odgovori samo JSON-om.
````
