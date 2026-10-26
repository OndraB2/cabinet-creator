# Cabinet Creator

3D návrhář skříněk a nábytku z deskového materiálu s kusovníkem pro nářez.

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # testy výpočtů (spoje, kusovník)
pnpm build      # statická verze do dist/
```

## Ovládání

- **Korpus…** vytvoří skříňku z vnějších rozměrů (dno/strop mezi boky nebo přes boky, záda, police).
  Přiložená záda (sololit/HDF) jsou standardně o 3 mm menší od každé vnější hrany a přepočítávají se s korpusem.
- Klik na desku = výběr, **Shift+klik** = více desek. Vpravo se upravují rozměry, poloha, materiál, hrany a léto.
  Do číselných polí jde psát i výpočet (`600-2*18`).
- **Spojit** (2 kolmé desky): první vybraná přesahuje, druhá se zkrátí/prodlouží k její ploše.
  **Prohodit přesah** otočí spoj (dno mezi boky ↔ boky na dně) a zachová vnější rozměr.
- **+ Police / + Příčka**: nastav počet, najeď do přihrádky skříňky a klikni. Zelený náhled ukáže rozměr; díl vyplní přihrádku
  (police mezi boky/příčkami, příčka mezi dnem/policemi), vloží se doprostřed volného místa a zůstane spojený.
  Materiál a přední hrana se převezmou z korpusu. Esc ukončí vkládání.
- **Kopírovat / Vložit** (Ctrl+C / Ctrl+V): vybrané police a příčky vložíš do jiné skříně – klikni do ní. Police
  zachovají výšku ode dna, příčky vzdálenost od levého boku; šířka, napojení a číslování se přizpůsobí cílové skříni.
  **Duplikovat** kopíruje celou skříň vedle, nebo díl uvnitř stejné skříně.
- **+ Šuplíky**: klikni do přihrádky a v dialogu nastav počet, výšky čel (odshora, zbytek rovnoměrně), výsuvy
  (kuličkové boční / spodní skryté, vůle na stranu, délka – automaticky nejdelší, co se vejde), čela (na dveře přes
  korpus / vložená, spára, hrana dokola), korpus šuplíku (materiál, o kolik nižší než čelo) a dno (přibité zespodu,
  v drážce, deska mezi stěnami). Dialog ukazuje rozměry všech dílů. Šuplíky se přepočítají se změnou korpusu;
  upravují se přes „Upravit šuplíky…“ u kteréhokoli jejich dílu.
- **Vložit mezi…** (2 rovnoběžné desky): police, příčky nebo záda přesně do mezery, i víc kusů rovnoměrně.
- Spojené desky se přepočítávají: posuneš bok → dno, strop a police změní délku.
- Pohled: levé tlačítko otáčí, pravé posouvá, kolečko přibližuje k místu pod kurzorem (blízko u cíle
  pokračuje průletem dál, nikdy pod podlahu). Dvojklik na desku nebo podlahu nastaví střed otáčení.
- Šipkami se deska posouvá a přichytává k plochám ostatních desek.
- **Místnost…**: jednoduchá obdélníková místnost (šířka, hloubka, výška, které stěny zobrazit) s **okny a
  dveřmi** (stěna, vzdálenost od rohu – u zadní/přední stěny od levé, u bočních od zadní –, šířka, výška, parapet). Skříně se při
  posouvání přichytí ke stěnám, podlaze i okrajům oken a dveří, nové skříně se staví hned vedle sebe od levého zadního rohu. Stěnou
  otočenou ke kameře je vidět skrz. Do kusovníku se nepočítá. **Na střed místnosti** posune vybrané skříně (stačí
  kterýkoli jejich díl) doprostřed mezi levou a pravou stěnu jako jeden celek.
- Seznam dílů vlevo je seskupený po skříňkách (šuplíky jako podskupina). **Oko** u dílu, šuplíku nebo skříňky ji
  skryje/zobrazí v 3D náhledu (v kusovníku zůstává). **H** skryje vybrané díly, **Shift+H** zobrazí vše.
- Záložka **Kusovník**: rozměry pro nářez (délka po létě, odečet ABS hrany), seskupené stejné díly,
  m² materiálu a metry hran. Export do CSV (Excel) a tisk/PDF.
- Projekt se průběžně ukládá v prohlížeči; **Uložit/Otevřít** pracuje se souborem `.cabinet.json`.

Všechny rozměry jsou v mm. Osy: X = šířka, Y = výška, Z = hloubka (+Z = předek).
