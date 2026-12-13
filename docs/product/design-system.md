# Body OS — Design System (Paper Design & Uniwind)

Bazuje bezpośrednio na DNA wizualnym referencji [Gestalt Stream](https://gestalt.stream/r/5d00933f-3818-497b-9860-612be0645615) — przełożonym na aplikację do zarządzania zdrowiem, samopoczuciem, sylwetką i siłownią.

**Dlaczego ta estetyka działa lepiej niż klasyczny czarny „fitness dashboard”:**
Aplikacja ma pomagać regulować układ nerwowy i podejmować spokojne decyzje, a nie pompować kortyzol krzykliwym czerwono-czarnym UI. Atmosferyczne niebo (`Dawn / Mist / Dusk`) niesie spokój i nastrój ekranu, a jasne, krystaliczne karty (`#FDFDFF`) dają maksymalną czytelność liczb i prostych wniosków.

---

## 1. Tokeny Kolorystyczne (CSS / Paper / Uniwind)

```css
:root {
  /* Ink & Text */
  --ink-primary: #1b2236; /* Główny tekst na kartach (głęboki granat, nie ostra czerń) */
  --ink-secondary: #687190; /* Opisy, jednostki, etykiety pomocnicze */
  --ink-on-haze: #ffffff; /* Tekst i ikony bezpośrednio na atmosferycznym tle */

  /* Surfaces */
  --surface-card: #fdfdff; /* Główna pływająca karta */
  --surface-quiet: #edeff8; /* Delikatne pigułki, przyciski drugorzędne, tła pól */
  --surface-divider: rgba(27, 34, 54, 0.085); /* Linie podziału wewnątrz kart */
  --surface-glass: rgba(255, 255, 255, 0.22); /* Pływające szkło na tle haze */
  --surface-glass-border: rgba(255, 255, 255, 0.36);
  --surface-glass-ink: rgba(
    22,
    28,
    46,
    0.78
  ); /* Przydymione ciemne szkło chrome: tab bar, orb konta */
  --surface-skeleton: #edeff8; /* Szkielet ładowania w białej karcie */
  --surface-skeleton-on-haze: rgba(255, 255, 255, 0.22); /* Szkielet ładowania na tle haze */

  /* Brand & Action Tint */
  --tint-primary: #4355c7; /* Akcja główna (przyciski CTA, aktywne wskaźniki) */
  --tint-soft: rgba(67, 85, 199, 0.11);

  /* Semantic Status (zestrojone z paletą — zero neonów) */
  --status-ok: #1e7a56; /* W normie / progres */
  --status-ok-bg: #e7f5ee;
  --status-watch: #b46218; /* Wymaga uwagi / obserwacja */
  --status-watch-bg: #fdf1e4;
  --status-alert: #c03a4b; /* Odchylenie / przeciążenie */
  --status-alert-bg: #fdecef;

  /* Activity Type (kolor typu aktywności z zegarka, tylko ikony i legendy) */
  --activity-run: #4355c7; /* Bieg */
  --activity-walk: #1e7a56; /* Spacer i wędrówka */
  --activity-ride: #7d56c2; /* Rower */
  --activity-swim: #2f86a6; /* Pływanie */
  --activity-other: #687190; /* Każdy inny typ */
}
```

### Atmosferyczne tła ekranów (`Haze`)

Każda z 4 zakładek ma własną temperaturę tła (jak w referencji Gestalt), z subtelnym ziarnem emulsji (`opacity: 0.023`) i delikatnym górnym winietowaniem pod kontrast białej typografii:

- **`haze-dawn` (Dziś / Cockpit):** chłodny błękit przechodzący w lawendę i pudrowy róż (`#4964A7 → #8598D9 → #C3BAE9 → #3D549D` + radial blush `rgb(246,204,230)`).
- **`haze-mist` (Analiza & Ciało):** spokojna, rozświetlona mgła (`#536DB1 → #8599D1 → #C5C8EB → #667DC2` + radial `rgb(223,191,229)`).
- **`haze-glow` (Jedzenie):** ciepła poświata dnia (`#5262AE → #9A8FD4 → #E9C6D8 → #5D69B8` + radial blush `rgb(255,214,186)`).
- **`haze-dusk` (Trening):** głębszy, skupiony wieczorny indygo (`#4B54A5 → #7F78CF → #B7A8E6 → #6671BF` + radial `rgb(246,190,221)`).

_Opcjonalna inteligencja nastroju:_ na ekranie **Dziś**, gdy system wykrywa wyraźny spadek regeneracji, tło delikatnie przechodzi w spokojniejszy, chłodniejszy wariant `mist` — bez alarmistycznej czerwieni na całym ekranie.

---

## 2. Typografia

Para fontów prosto z referencji Gestalt (świetnie wspiera polskie znaki diakrytyczne `ą ć ę ł ń ó ś ź ż`):

- **Editorial Serif — `Newsreader`** (fallback: `'Iowan Old Style', Georgia, serif`):
  - `Display / Greeting`: `40px / 44px`, weight `400`, tracking `-0.022em`, kolor `#FFFFFF`, delikatny cień `0 2px 30px rgba(34,48,116,0.28)`.
  - `Card Title & Hero Numbers`: `21–24px / 26px`, weight `460`, `font-variant-numeric: lining-nums tabular-nums`.
  - **Bez refleksyjnych hintów na haze:** nie dodajemy wyśrodkowanych kursywowych podpowiedzi ani mott na tle haze pod kartami.
- **UI Sans — `Geist`** (fallback: `-apple-system, 'SF Pro Text', sans-serif`):
  - `Body`: `14–15px / 20px`, weight `400`.
  - `Label / Strong`: `14–15px / 20px`, weight `500`.
  - `Caption / Fact Label`: `12–13px / 17px`, kolor `--ink-secondary`.
  - **Zasada twarda:** każda wartość liczbowo-pomiarowa (`54 ms`, `82,4 kg`, `87,5 × 8`) używa `font-variant-numeric: tabular-nums`.

---

## 3. Geometria, Cienie i Szkło

| Element                                        | Promień (`radius`)  | Cień / Wykończenie                                                                                                                            |
| :--------------------------------------------- | :------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **Karta główna (`.card`)**                     | `30px`              | `inset 0 1px 0 #fff`, `0 22px 40px -22px rgba(28,42,110,0.42)`, `0 3px 10px -3px rgba(28,42,110,0.10)`                                        |
| **Karta Hero (`.card-hero`)**                  | `30px`              | Jak wyżej + delikatny różowy refleks w prawym górnym rogu: `radial-gradient(130% 100% at 100% 0%, rgba(255,224,238,0.58) 0, transparent 52%)` |
| **Kafelek dotykowy (`.tile`)**                 | `14px` (`48×48px`)  | Gradient `#FFFFFF → #EFF1FA`, delikatny dolny rant `inset 0 -3px 0 rgba(67,85,199,0.09)` + `0 0 0 1px rgba(27,34,54,0.06)`                    |
| **Przycisk główny (`.btn-primary`)**           | `999px` (`h: 44px`) | Tło `--tint-primary`, tekst `#fff`, bez cienia                                                                                                |
| **Przycisk cichy (`.btn-quiet`)**              | `999px` (`h: 44px`) | Tło `--surface-quiet`, tekst `--ink-primary`, bez cienia                                                                                      |
| **Pole tekstowe**                              | `14px` (`h: 44px`)  | Tło `--surface-quiet`                                                                                                                         |
| **Szkło jasne (Day Strip, Segmented, banery)** | `20px` / `999px`    | `backdrop-filter: blur(20px)`, `--surface-glass` + wewnętrzny obrys `0.5px` `--surface-glass-border`                                          |
| **Szkło ciemne (Tab Bar, orb konta)**          | `32px` / `999px`    | Ciemny blur (`48`), `--surface-glass-ink`, bez obrysu; czytelne także nad białą kartą                                                         |

**Skala promieni:** `30` (karty), `20` (panele wewnątrz kart, szkło), `14` (pola, kafelki), `999` (przyciski, pigułki). Innych wartości nie używamy.

**Wysokość kontrolek:** każdy element dotykowy ma co najmniej `44px`.

**Ładowanie bez skoków układu:** stan ładowania to szkielet (`Skeleton`) o docelowej geometrii karty, którą zastąpi. Ponowne pobranie danych, które są już na ekranie, nie wraca do szkieletu: zmiana dnia zostawia poprzedni dzień przygaszony do czasu nadejścia nowego, a komunikaty zapisu i błędów mają zarezerwowaną linię.

**Arkusze:** u góry uchwyt (`36×5px`) oraz okrągły przycisk zamknięcia `44px` z ikoną ×, zamiast tekstu „Zamknij”.

---

## 4. Katalog Komponentów (Paper Sticker Sheet)

1. **`HeroStatusCard`** — główna karta dnia z kafelkiem `.tile` po lewej (kluczowa liczba lub symbol statusu), tytułem w `Newsreader`, krótkim werdyktem po ludzku oraz 3-kolumnową belką faktów (`facts`: np. _Sen / Stres nocny / Tętno_).
2. **`ActionPromptCard`** — kompaktowa karta z jednym konkretnym pytaniem lub akcją (np. check-in poranny, potwierdzenie eksperymentu, synchronizacja wagi S400) i przyciskiem `btn-primary`.
3. **`DayStrip`** — poziomy pasek ostatnich 7 dni na tle `haze` (aktywny dzień = biała karta `58×72px`, pozostałe = półprzezroczyste szkło) z mini pierścieniem kompletności danych u dołu.
4. **`GlassSegmentedControl`** — 2-pozycyjny przełącznik na szkle (np. `Wzorce | Eksperyment` na Analizie lub `Waga i obwody | Krew` na Ciele).
5. **`CorrelationRow`** — wiersz w karcie: po lewej kafelek `.tile` z efektem (`−13%`, `+7%`), w środku nazwa nawyku + liczność próby (`14 nocy`), po prawej wpływ na biomarkery.
6. **`LabRangeRow`** — wiersz markera krwi z czystym paskiem zakresu **optymalnego** (nie tylko laboratoryjnego) i punktem aktualnego wyniku.
7. **`SetTileRow`** — wiersz serii na siłowni: kafelek z numerem serii (kliknięcie animuje check w `--tint-primary`, dokładnie jak animacja potwierdzenia z referencji Gestalt!), w środku ciężar × powtórzenia + poprzedni wynik, po prawej RIR.
8. **`FloatingIslandTabBar`** — pływająca pigułka nawigacji u dołu (`h: 64px`, `r: 32px`), 5 ikon: **Dziś**, **Analiza**, **Jedzenie**, **Ciało**, **Trening** — na ciemnym szkle, aktywna zakładka rozwija pigułkę i etykietę jedną sprężyną, a ekrany przenikają się na wspólnym tle haze.

---

## 5. Jak przenieść to do Paper Design

1. **Opcja z Paper MCP (najszybsza):** Po podpięciu serwera `paper-desktop` (lub `https://mcp.paper.design`) do T3 Code mogę bezpośrednio wygenerować ten sticker sheet i wszystkie 4 artboardy iPhone (`402 × 874 px`) prosto na Twoim otwartym canvasie w Paper.
2. **Opcja od razu (bez MCP):** Plik [design-system.html](./design-system.html) używa czystego HTML + CSS Flexbox + tych samych tokenów, więc możesz go otworzyć w Paper / zaimportować przez Paper Snapshot, a tokeny z sekcji 1 przenieść 1:1 do `apps/mobile/global.css` (Uniwind).
