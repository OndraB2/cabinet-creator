# Kerfmate

3D návrhář skříněk a nábytku z deskového materiálu s kusovníkem pro nářez.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # testy výpočtů (spoje, kusovník)
pnpm build      # statická verze do dist/
```

Funkce dodavatele Demos (kódy sortimentu, export objednávky) se vypnou řádkem `VITE_DEMOS=off`
v souboru `.env.local` (git ho ignoruje); smazáním řádku se zase zapnou. Vypnuté se ceník Demos
do buildu vůbec nedostane.

## Nasazení

Web běží na Cloudflare Workers (statické soubory) napojených na GitHub: každý push do `master` se sám sestaví a nasadí,
ostatní větve dostanou náhledovou adresu. Nastavení projektu v Cloudflare:

- Build command `pnpm run build`, deploy command `npx wrangler deploy` (nahraje `dist` podle `wrangler.jsonc`)
- Build variable `VITE_DEMOS=off` (veřejný web je bez funkcí Demos)

Hlavičky pro cache jsou v `public/_headers`.

Na telefonu (a malém dotykovém tabletu) se místo editoru ukáže úvodní stránka s reelem (`public/reel.mp4`,
`public/reel.jpg`) a tlačítkem pro poslání odkazu na počítač; editor se načte, až když ho někdo přesto otevře.

## Ovládání

- **CS / EN** vpravo nahoře přepíná jazyk (poprvé se vybere podle prohlížeče). Nové díly dostanou názvy
  v aktuálním jazyce, už existující si svoje názvy nechají. Export Demos je vždy v jejich českém formátu.
- **Korpus…** vytvoří skříňku z vnějších rozměrů (dno/strop mezi boky nebo přes boky, záda, police).
  Přiložená záda (sololit/HDF) jsou standardně o 3 mm menší od každé vnější hrany a přepočítávají se s korpusem.
- **Celá skříňka**: jeden klik vybere jednu desku, **dvojklik** (nebo klik na skupinu v seznamu dílů) celou skříňku –
  vpravo je pak její název, **rozměry skříňky** (vnější šířka, výška, hloubka) a její šuplíky a dvířka. Šířka roste doprava, výška nahoru, hloubka dopředu – desky napříč se prodlouží, protější
  strana a díly za polovinou skříňky se posunou, šuplíky a dvířka se přepočítají.
- Klik na desku = výběr, **Shift+klik** = více desek. Vpravo se upravují rozměry, poloha, materiál, hrany a léto.
  Do číselných polí jde psát i výpočet (`600-2*18`).
- **+ Dvířka**: klikni do skříně – dvířka (1 nebo 2 křídla podle šířky) zakryjí celou skříň; když skříň už má
  šuplíky, jen přihrádku, kam klikneš (v dialogu jde přepnout). Na korpus nebo vložená, spára, hrana, materiál.
  Za vloženými dvířky se police a příčky vpředu samy zkrátí o tloušťku dvířek + 2 mm (a zase prodlouží, když dvířka
  zmizí nebo jsou na korpus).
  Přepočítávají se se skříní.
- **Otevřít/zavřít** dvířka a šuplíky (jen náhled): klávesa **O** pro vybrané (bez výběru všechny), tlačítko
  „Otevřít vše / Zavřít vše“ v rohu 3D pohledu, nebo „Vysunout / Otevřít křídlo“ ve vlastnostech dílu. Strana pantů
  jednokřídlých dvířek se volí v dialogu.
- **Spojit** (2 kolmé desky, tlačítka vpravo ve vlastnostech při výběru dvou desek): první vybraná přesahuje, druhá se zkrátí/prodlouží k její ploše.
  **Prohodit přesah** otočí spoj (dno mezi boky ↔ boky na dně) a zachová vnější rozměr.
- **+ Police / + Příčka**: nastav počet, najeď do přihrádky skříňky a klikni. Zelený náhled ukáže rozměr; díl vyplní přihrádku
  (police mezi boky/příčkami, příčka mezi dnem/policemi), vloží se doprostřed volného místa a zůstane spojený.
  Materiál a přední hrana se převezmou z korpusu. Esc ukončí vkládání.
- **Knihovna…**: vybranou skříňku (stačí kliknout na kterýkoli její díl) uložíš i se šuplíky, dvířky, materiály
  a hranami do knihovny v prohlížeči nebo stáhneš jako soubor `.unit.json`; ze souboru ji zase nahraješ. Uložené
  skříňky mají náhled, **Vložit** je postaví vedle ostatních (s volným názvem, např. „Komoda 2“, materiály
  se spárují s těmi v projektu) a hned ji můžeš umístit: klikni na bod na ní (např. roh) a na místo v nákresu, kam
  ho dát. Vnější rohy celých skříněk se chytají přednostně, takže přiložit skříňku roh na roh vyjde přesně;
  Esc ji nechá, kde je.
- **Kopírovat / Vložit** (Ctrl+C / Ctrl+V): vybrané police a příčky vložíš do jiné skříně – klikni do ní. Police
  zachovají výšku ode dna, příčky vzdálenost od levého boku; šířka, napojení a číslování se přizpůsobí cílové skříni.
  **Posunout** (G): vybrané díly nebo skříňku (dvojklik) přesune stejně – klikni na bod na nich a pak, kam ho dát;
  přichytávání i zámek os X / Y / Z fungují jako u duplikování.
  **Duplikovat** (Ctrl+D): klikni na výchozí bod na vybraných dílech a pak, kam ho přesunout – kopie se posune
  o rozdíl. Body se přichytí k rohům, hranám a plochám desek, X / Y / Z zamkne posun na jednu osu, pravé tlačítko
  vybere výchozí bod znovu. Kopie celé skříně je nová skříň; police posunutá jen nahoru/dolů zůstane spojená
  s boky, odsunutá jinam je samostatná deska.
- **+ Šuplíky**: klikni do přihrádky a v dialogu nastav počet, výšky čel (odshora, zbytek rovnoměrně), výsuvy –
  **systém výsuvů** (Blum TANDEM/MOVENTO, Hettich Quadro IW 21 / IW 23, kuličkové boční) vyplní rozměry podle
  výrobce; nové šuplíky začínají na Hettich Quadro IW 23 s vloženými čely, dnem mezi stěnami 13 mm nad spodkem
  bočnic a mezerou pod dnem 27,5 mm –
  (kuličkové boční s vůlí na stranu / spodní skryté s odstupem vnitřní plochy bočnice od stěny podle výrobce,
  např. 21 mm, délka – automaticky nejdelší, co se vejde, plnovýsuv ano/ne), čela (na dveře přes
  korpus / vložená, spára, hrana dokola), korpus šuplíku (materiál, o kolik nižší než čelo, mezera pod dnem šuplíku –
  prázdné = na střed) a dno (přibité zespodu,
  v drážce, deska mezi stěnami – u drážky a desky mezi stěnami i přesah pod dno: přesahují bočnice, volitelně i přední stěna; zadní stěna stojí na
  dně a dno pod ní vede až k její vnější ploše). Dialog ukazuje rozměry všech dílů. Šuplíky se přepočítají se změnou korpusu;
  upravují se přes „Upravit šuplíky…“ u kteréhokoli jejich dílu.
- **Vložit mezi…** (2 rovnoběžné desky): police, příčky nebo záda přesně do mezery, i víc kusů rovnoměrně.
- Spojené desky se přepočítávají: posuneš bok → dno, strop a police změní délku.
- Pohled: levé tlačítko otáčí, pravé posouvá, kolečko přibližuje k místu pod kurzorem (blízko u cíle
  pokračuje průletem dál, nikdy pod podlahu). Dvojklik na desku nebo podlahu nastaví střed otáčení;
  dvojklik na skříňku ji navíc vybere celou.
- Šipkami se deska posouvá a přichytává k plochám ostatních desek.
- **Metr** (klávesa **M**): klikni na začátek a konec – měří se jen podél osy X, Y nebo Z. Osa se vybere podle směru
  tahu, přednost má kolmice na stěnu, na kterou ukazuješ; **X / Y / Z** osu zamkne (znovu = automaticky). Pravé
  tlačítko zruší začátek, míry zůstanou vidět do **Esc**.
- **Chytání bodů** (metr, Posunout, Duplikovat, umístění z knihovny): bod se chytá jen na **viditelné rohy a hrany**
  skříněk a desek (ne na ty schované za jinou deskou); s podrženým **Ctrl** zvolíš libovolný bod volně – na ploše
  desky, podlaze nebo stěně místnosti. Hrany (ABS) se při tom skryjí, rozměry desek zůstanou.
- **Místnost…**: jednoduchá obdélníková místnost (šířka, hloubka, výška, které stěny zobrazit) s **okny a
  dveřmi** (stěna, vzdálenost od rohu – u zadní/přední stěny od levé, u bočních od zadní –, šířka, výška, parapet). Skříně se při
  posouvání přichytí ke stěnám, podlaze i okrajům oken a dveří, nové skříně se staví hned vedle sebe od levého zadního rohu. Stěnou
  otočenou ke kameře je vidět skrz. Do kusovníku se nepočítá. **Na střed místnosti** posune vybrané skříně (stačí
  kterýkoli jejich díl) doprostřed mezi levou a pravou stěnu jako jeden celek.
- Seznam dílů vlevo je seskupený po skříňkách (šuplíky jako podskupina). **Oko** u dílu, šuplíku nebo skříňky ji
  skryje/zobrazí v 3D náhledu (v kusovníku zůstává). **H** skryje vybrané díly, **Shift+H** zobrazí vše.
- Záložka **Kusovník**: rozměry pro nářez (délka po létě, odečet ABS hrany), seskupené stejné díly,
  m² materiálu a metry hran. Export do CSV (Excel), tisk/PDF a **Export Demos** – objednávka nářezu ve formátu
  Demos (hotové rozměry včetně hran, kódy sortimentu desek a hran z okna Materiály, přední/zadní hrana = na délce,
  má léta ano/ne; podle vzoru Demosu bez hlavičky, se středníkem, rozměry s desetinnou čárkou, UTF-8). Materiál bez kódu se vypíše do poznámky.
- Kód sortimentu v okně **Materiály** se vyhledává v ceníku Demos podle kódu nebo názvu (např. „h3734 18“),
  ukáže název, cenu po slevě a upozorní na jinou tloušťku. Nový ceník: stáhnout export z Demosu a spustit
  `pnpm catalog:demos "Export ceníku.csv"` (přepíše `src/data/demos-catalog.json`).
- **Vzhled desek**: výběr dekoru z ceníku nastaví i vzhled (dřevo / kámen a beton / jednobarevná) a barvu podle
  názvu – dřevina, barva, „světlý“, „tm.“, písmeno kódu Egger (H dřevo, U/W jednobarevná, F kámen). Textury se
  generují (ne fotky dekorů), dřevo běží po létě dílu. Ručně se dá změnit ve sloupci **Vzhled**; tlačítko
  **Textury** v náhledu je vypne (jen barvy).
- Tlačítko **Hrany** v náhledu skryje/zobrazí hrany; díly zůstávají v hotovém rozměru včetně hran.
- Projekt se průběžně ukládá v prohlížeči; **Uložit/Otevřít** pracuje se souborem `.cabinet.json`.

Všechny rozměry jsou v mm. Osy: X = šířka, Y = výška, Z = hloubka (+Z = předek).
