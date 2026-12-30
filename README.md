# Homlokra!

Magyar nyelvű, homlokra tehető szókitalálós társasjáték iPhone-ra optimalizált webalkalmazásként.
Saját név, saját kinézet és saját összeállítású szópaklik; a Heads Up! és a Charades! csak a játékmenet mintája volt.

## Hogyan működnek a mintajátékok

| | Heads Up! (Warner Bros.) | Charades! (FatChicken Studios) |
|---|---|---|
| Alap | Telefon a homlokon, a többiek magyaráznak | Ugyanaz |
| Irányítás | Le = megvan, fel = passz | Döntés le vagy fel = új kártya |
| Kör | 60 mp, nem állítható | A bolti leírás nem közli |
| Kör vége | Lista: eltalált, passzolt, lejárt | – |
| Témák | 100+ pakli, többségük fizetős csomag | 100+ pakli, egy részük gyűjtött érmékért nyílik |
| Feladattípus | Körülírás, mutogatás, akcentus, zene | Tánc, ének, színjáték, rajz, kvíz |
| Extra | Videó a körről, saját pakli, csapatok | Kedvencek, saját pakli |
| Gyakori panasz | Nincs időállítás, kereső, csoportosítás | Saját szavak nem javíthatók |

Források: a két App Store-oldal és a hozzájuk írt vélemények, a Heads Up! Google Play-oldala, az iMore ismertetője,
valamint a Wikipédia Charades szócikke a klasszikus mutogatós szabályokhoz és kézjelekhez.

## Felépítés

- `decks.js`: szópaklik, három nehézségi szinttel és játékmóddal
- `logic.js`: döntésfelismerés, szóhúzás ismétlés nélkül, csapatpontozás (böngésző nélkül tesztelhető)
- `app.js`: képernyők és a kör menete
- `sound.js`: generált hangok; `recorder.js`: opcionális videó, ami a telefonon marad
- `sw.js`: net nélküli indulás

Nincs szerver, nincs követés: minden adat a telefon böngészőjében marad.

## Fejlesztés

```bash
npm test
```

Böngészős teszt (telepített Chrome és `playwright-core` kell hozzá): `node tests/e2e.mjs <projektmappa> <képernyőképek mappája> [élő cím]`
