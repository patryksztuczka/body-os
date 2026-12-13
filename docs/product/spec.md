# Body Operating Center — Specyfikacja Techniczna i Produktowa (v0.2)

**Cel użytkownika:** Poprawiać **zdrowie**, **samopoczucie i energię**, **progresować na siłowni** oraz **osiągnąć docelową sylwetkę** — na bazie twardych danych, bez motywacyjnej waty i bez przytłaczania statystycznym żargonem.

**Zasada prezentacji (Zero ściemy, ludzki język):**

- **Pod maską:** pełna, jawna matematyka (60-dniowe bazy norm, odchylenia standardowe, wygładzanie EWMA, bezpieczniki liczności próby `n ≥ 7`).
- **Na ekranie:** spokojny, zrozumiały język i konkretna odpowiedź na pytania: _„Jak stoi dziś mój organizm?”_, _„Co konkretnie mogę poprawić?”_, _„Czy to, co robię, daje efekt?”_. Surowe wzory i liczby są zawsze o 1 kliknięcie dalej („Pokaż liczby”).

---

## 1. Architektura na bazie `boberstack`

- **Host:** **Cloudflare Workers** (`apps/infra/alchemy.run.ts` + `apps/infra/src/worker.ts`) przez **Alchemy 2**.
- **Baza danych:** **PostgreSQL** przez Cloudflare **Hyperdrive** (Effect SQL + migracje w `packages/database`).
- **Storage binarny:** Cloudflare **R2** (opcjonalnie: archiwum `.fit` z Garmina, PDF-y badań krwi).
- **Harmonogramy:** Cloudflare **Cron Triggers** (sync Garmin Connect co 1–2h + nocne przeliczanie baz norm, anomalii i korelacji).
- **Kontrakty (`@boberstack/capability` + Effect 4):** jedna definicja w `packages/domain` automatycznie zasila:
  1. **iPhone (`apps/mobile`)** — Expo 58, React 19, React Native 0.88, Uniwind (Tailwind 4), `@effect/atom-react`, `@better-auth/expo`, `expo-dev-client`.
  2. **Remote MCP Server** — główny kanał pracy z AI (Claude, T3 Code, Cursor itd.) na tym samym Workerze.
  3. **CLI (`apps/cli`)** — backfill, diagnostyka synchronizacji, ręczne testy.
- **Zakres przy zakładaniu projektu z szablonu:**
  - **Wycinamy:** `apps/desktop`, przykładowy kontekst `todos`.
  - **`apps/web`:** zostawiamy **wyłącznie minimalne ekrany do autoryzacji i łączenia z MCP** (logowanie `better-auth`, ekran zgody OAuth 2.1 dla klientów MCP, generowanie/unieważnianie tokenu MCP). Zero dublowania dashboardu mobilnego.

---

## 2. Sprzęt i Ingestia Danych (Potwierdzone decyzje)

### 2.1. Garmin Epix 2 Pro (Elevate Gen 5) — Direct Garmin Connect

- **Priorytet:** bezpośredni konektor **Garmin Connect** (OAuth1/OAuth2 w TypeScript na Cloudflare Workerze w stylu `garth`, sesja szyfrowana w Postgres/Secrets, automatyczny refresh).
- **Bezpieczna abstrakcja:** interfejs `TelemetryProvider` w `packages/core/src/telemetry` — pozwala podpiąć Intervals.icu jako zapasowy adapter bez dotykania reszty systemu, gdyby Garmin chwilowo zmienił flow logowania.
- **Pobierane sygnały z Epix 2 Pro:**
  - _Rdzeń diagnostyczny:_ nocne HRV (średnia + próbki), tętno spoczynkowe (RHR), całodobowy i **nocny stres**, czas snu + godzina zaśnięcia i pobudki (regularność rytmu dobowego), **delta temperatury skóry w nocy**, częstość oddechów w nocy, kroki (NEAT), aktywności i obciążenie treningowe.
  - _Kontekst poboczny (bez uruchamiania alertów):_ fazy snu, Garmin Body Battery / Sleep Score.

### 2.2. Waga Xiaomi Scale S400 & Pomiary Ciała

- **Odczyt na iPhone:** S400 szyfruje ramki BLE (MiBeacon v5), więc najczystsza ścieżka bez tarcia to **Mi Fitness → Apple HealthKit → nasza aplikacja iOS** (automatyczny odczyt `HKQuantityTypeIdentifierBodyMass` przez natywny moduł HealthKit w `expo-dev-client`). Opcjonalnie w przyszłości: bezpośredni odczyt BLE po dodaniu `bindkey` z konta Xiaomi.
- **Zasada analityczna dla sylwetki:**
  - Decyzje opieramy na **wygładzonym trendzie masy ciała (EWMA ≈ 7 dni)** oraz **obwodzie talii raz w tygodniu** (najczystszy domowy wskaźnik tkanki tłuszczowej).
  - Odczyty BIA z S400 (BF%, mięśnie, woda) zapisujemy tylko pomocniczo — nigdy jako podstawę alertów.
  - Dodatkowo: obwody kontrolne (klatka, ramię, udo) raz na 2–4 tyg. + **badania krwi** (morfologia, glukoza/insulina/HOMA-IR, lipidogram/ApoB, ferrytyna, wit. D3, TSH/FT3/FT4, testosteron) jako kalibracja zdrowia co 6–12 miesięcy.

---

## 3. Mapa Kontekstów Domenowych (4 cele użytkownika)

| Kontekst          | Jak wspiera Twoje cele   | Główna odpowiedzialność                                                                                                                         |
| :---------------- | :----------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| **`identity`**    | Bezpieczeństwo           | `better-auth` + `@better-auth/expo` + OAuth/tokeny MCP.                                                                                         |
| **`telemetry`**   | Zdrowie, Samopoczucie    | Direct Garmin Connect sync (Epix 2 Pro), normalizacja dni i aktywności.                                                                         |
| **`body`**        | Sylwetka, Zdrowie        | Waga S400 (HealthKit → trend EWMA), obwody (talia, WHtR, US Navy), panel badań krwi.                                                            |
| **`context`**     | Samopoczucie             | 5-sekundowy check-in: 1-tap tagi (`późna kolacja`, `kofeina >15:00`, `alkohol`, `stres praca`, `sauna`, `ekrany`), energia, bolesność, notatka. |
| **`diagnostics`** | Wszystkie 4 cele         | 60-dniowa osobista norma, reguły diagnostyczne tłumaczone na prosty język, korelacje tagów (min. `n ≥ 7`), **Eksperymenty N=1**.                |
| **`training`**    | Progres siłowy, Sylwetka | Szablony siłowe, szybkie logowanie serii (`kg × powt @ RIR`), e1RM, tygodniowe serie robocze na partię + sygnał z regeneracji.                  |
| **`nutrition`**   | Sylwetka, Samopoczucie   | Zakładka „Jedzenie”: kopia bazy Open Food Facts, Twoje produkty i porcje, przepisy, wpisy w posiłkach z godziną, cel dzienny, pełne dni.        |

---

## 4. Jak system tłumaczy dane na decyzje (4 filary)

1. **Zdrowie:**
   - Wczesny sygnał infekcji / stanu zapalnego (`temp. skóry +0.5°C` + podbite RHR lub oddech) → _„Organizm prawdopodobnie walczy z infekcją — odpuść dziś ciężki trening”_.
   - Badania krwi oceniane względem **zakresu optymalnego**, nie tylko minimum laboratoryjnego.
2. **Samopoczucie i energia:**
   - Blokada nocnej regeneracji (wysoki stres nocny + podbite RHR w 1. połowie nocy) powiązana z wczorajszymi tagami (_późna kolacja, alkohol, kofeina, stres w pracy_).
   - Rozjechany rytm snu (_Social Jetlag > 60 min_) i skumulowany dług senny 7d.
   - Stres w dni nietreningowe → wyraźne oddzielenie przeciążenia pracą od przeciążenia siłownią.
3. **Progres na siłowni:**
   - Gdy regeneracja spada przez ≥ 3 dni z rzędu → sugestia: _„Utrzymaj ciężar, zrób o 25–30% mniej serii roboczych”_.
   - Brak progresu siły (e1RM) przez 3 kolejne treningi przy wysokim wysiłku (RIR ≤ 1.5, a bez RIR: RPE treningu ≥ 7) → sygnał na deload lub zmianę objętości. Gdy nie ma ani RIR, ani RPE, potrzebne są 4 treningi.
4. **Sylwetka:**
   - Zestawienie **trendu wagi (S400) + obwodu talii + progresu siły**:
     - Waga spada 0,3–0,6 kg/tyg + talia spada + siła trzyma → _„Redukcja idzie książkowo”_.
     - Waga rośnie szybko + talia rośnie + siła stoi → _„Nadwyżka idzie głównie w tłuszcz — zetnij lekko kalorie lub popraw sen”_.
     - Spadek codziennych kroków (NEAT) > 20% po ciężkich treningach → sygnał nieświadomej kompensacji.

---

## 5. Jedzenie (kontekst `nutrition`)

Zakładka **Jedzenie** na iPhonie i narzędzia MCP zapisują, co jesz, i odpowiadają na te same trzy pytania co reszta systemu. Słowa, których używa kod, są w [glosariuszu Nutrition](../internals/nutrition/GLOSSARY.md), a decyzje w [ADR-ach Nutrition](../internals/nutrition/adr) i [Diagnostics ADR 0001](../internals/diagnostics/adr/0001-energy-expenditure-comes-from-the-energy-balance-of-full-days.md). Makiety: plik Paper „Body OS · Design System & iPhone”, strona „Jedzenie · v1”.

### 5.1. Dziś: ile zostało i ile białka brakuje

- Dzień pokazuje **„Zostało na dziś”** (cel minus zjedzone) albo **„Ponad cel o”**, pod spodem „Zjedzone 1 230 z 2 350”. Karta białka ma gramy, g/kg i pasek, a pod nią węglowodany, tłuszcz i błonnik względem celów pomocniczych.
- Posiłki to śniadanie, obiad, kolacja i przekąska. Każdy wpis ma godzinę, bo od niej zależy reguła późnego posiłku. Wiersz „Dodaj kolację · Do 20:10 · 3 h przed snem” bierze godzinę z Twojej normy zaśnięcia.
- Na dole jedno zdanie podpowiedzi według stałych reguł, bez modelu: „Do celu białka brakuje 69 g. Twaróg albo skyr do kolacji domknie dzień.” Po przekroczeniu celu: „Jeden dzień nie zmienia tempa. Jutro ten sam cel, bez odrabiania.”
- Od 20:00 dzień z wpisami pyta **„To wszystko na dziś?”**. „Tak, dzień pełny” zamyka dzień. Tylko pełne dni liczą się do wydatku, a zamknięty dzień można otworzyć ponownie.
- Dodanie produktu trwa kilka sekund: Ostatnie i Ulubione jednym „+”, wyszukiwarka po własnej kopii bazy Open Food Facts, kod kreskowy, etykieta, przepisy z wagą po ugotowaniu i kopiowanie z wczoraj. Bez sieci dzień dalej przyjmuje wpisy i wysyła je, gdy wróci zasięg.

### 5.2. Co zmienić: białko i godzina ostatniego posiłku

Reguły o jedzeniu trafiają do istniejących filarów. Piątego filaru nie ma.

- **Sylwetka:** białko średnio poniżej 90% celu w 5 z 7 ostatnich pełnych dni daje wniosek Uwaga.
- **Samopoczucie:** ostatni posiłek mniej niż 3 h przed zaśnięciem razem ze snem albo HRV poniżej normy. Godziny wpisów dają ten fakt same, więc tag `późna kolacja` jest potrzebny tylko w dni bez wpisów.
- **Eksperymenty** o jedzeniu („kolacja 3 h przed snem”, „białko co najmniej do celu”) liczą trzymanie się planu z wpisów. Nie zaznaczasz go ręcznie.

### 5.3. Czy działa: wydatek i tempo trendu wagi

- **Wydatek** liczy Diagnostics z tego, co jesz, i z trendu wagi, nie z zegarka: średnie spożycie z pełnych dni w ostatnich 28 dniach plus spadek trendu wagi w kg × 7 700 kcal, podzielony przez 28. Pierwszy wynik pojawia się po 14 pełnych dniach i 8 ważeniach. Wcześniej ekran pokazuje postęp („5 z 14 dni”), a cel ustawiasz sam.
- **Tempo na tydzień:** utrzymanie, −0,25 kg albo −0,5 kg. Cel to wydatek minus tempo × 7 700 / 7, zaokrąglony do 50 kcal. Nowy cel obowiązuje od jutra, a przeszłe dni zachowują swój.
- Gdy trend wagi przez 3 tygodnie odbiega od wybranego tempa o ponad połowę, wniosek proponuje nowy cel w kcal. „Redukcja idzie książkowo” i „Nadwyżka idzie głównie w tłuszcz” podają konkretne kalorie, gdy wydatek jest znany.

### 5.4. Cel

Cel to kalorie na dzień i białko w g/kg (1,6, 1,8, 2,0 albo 2,2) razem z masą z trendu wagi, przy której go ustawiono. Gramy białka wynikają z tych dwóch liczb, więc Nutrition nie czyta Body. Cele pomocnicze liczą się same: tłuszcz 0,9 g/kg, węglowodany z reszty kalorii, błonnik 30 g, każdy zaokrąglony do 5 g. Cel na start, zanim wydatek jest znany, podpowiada masa × 30 kcal („przy 82 kg zwykle ok. 2 450”).

### 5.5. Narzędzia MCP

- **Odczyt:** `body_os.search_products`, `body_os.find_product_by_barcode`, `body_os.get_food_day`, `body_os.list_food_days`, `body_os.list_recent_foods`, `body_os.list_favourites`, `body_os.list_recipes`, `body_os.get_energy_balance`, `body_os.get_food_day_guidance`.
- **Zapis:** `body_os.log_food` (jedna albo wiele pozycji), `body_os.update_food_entry`, `body_os.delete_food_entry`, `body_os.set_meal_time`, `body_os.close_food_day`, `body_os.reopen_food_day`, `body_os.set_nutrition_goal`, `body_os.create_personal_product`, `body_os.update_personal_product`, `body_os.delete_personal_product`, `body_os.add_serving`, `body_os.set_favourite`, `body_os.create_recipe`, `body_os.update_recipe`, `body_os.delete_recipe`, `body_os.create_recipe_from_meal`.
- Api nie ma własnego modelu językowego. „200 g twarogu na kolację” asystent zapisuje sam, przez `search_products` i `log_food`. Kod i etykietę czyta telefon, a api dostaje tylko liczby.

---

## 6. Warstwa MCP (`@boberstack/capability` na Cloudflare)

- **Odczyt i diagnoza:** `body_os.get_daily_cockpit`, `body_os.diagnose_period` _(główne narzędzie kompozytowe — w 1 wywołaniu zwraca trendy, anomalie, korelacje i kontekst treningu)_, `body_os.get_biomarker_series`, `body_os.list_activities`, `body_os.get_tag_correlations`, `body_os.get_body_and_labs`, `body_os.get_training_load`, `body_os.get_experiment_report`.
- **Zapis i akcje:** `body_os.log_daily_context`, `body_os.log_body_measurement`, `body_os.log_lab_results` _(wrzucasz PDF badań do AI → agent zapisuje ustrukturyzowane markery)_, `body_os.start_experiment`, `body_os.log_experiment_adherence`, `body_os.log_strength_session`, `body_os.sync_telemetry_now`.

---

## 7. Design System & Makiety

System wizualny oparty o referencję Gestalt (`Newsreader` + `Geist` + atmosferyczne tła `Dawn / Mist / Dusk` + karty `#FDFDFF` o promieniu `30px` + pływające szkło iOS) opisany jest w osobnym dokumencie [design-system.md](./design-system.md) gotowym pod **Paper Design** oraz `packages/ui` / Uniwind.
