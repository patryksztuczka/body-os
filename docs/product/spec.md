# Body Operating Center — Specyfikacja Techniczna i Produktowa (v0.2)

**Cel użytkownika:** Poprawiać **zdrowie**, **samopoczucie i energię**, **progresować na siłowni** oraz **osiągnąć docelową sylwetkę** — na bazie twardych danych, bez motywacyjnej waty i bez przytłaczania statystycznym żargonem.

**Zasada prezentacji (Zero ściemy, ludzki język):**

- **Pod maską:** pełna, jawna matematyka (60-dniowe bazy norm, odchylenia standardowe, wygładzanie EWMA, bezpieczniki liczności próby `n ≥ 7`).
- **Na ekranie:** spokojny, zrozumiały język i konkretna odpowiedź na pytania: _„Jak stoi dziś mój organizm?”_, _„Co konkretnie mogę poprawić?”_, _„Czy to, co robię, daje efekt?”_. Surowe wzory i liczby są zawsze o 1 kliknięcie dalej („Pokaż liczby”).

---

## 1. Architektura na bazie `boberstack`

- **Host:** **Cloudflare Workers** (`apps/infra/cloudflare.run.ts` + `apps/infra/src/worker.ts`) przez **Alchemy 2**.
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
   - Brak progresu siły (e1RM) przez 3 kolejne treningi przy wysokim wysiłku (RIR ≤ 1.5) → sygnał na deload lub zmianę objętości.
4. **Sylwetka:**
   - Zestawienie **trendu wagi (S400) + obwodu talii + progresu siły**:
     - Waga spada 0,3–0,6 kg/tyg + talia spada + siła trzyma → _„Redukcja idzie książkowo”_.
     - Waga rośnie szybko + talia rośnie + siła stoi → _„Nadwyżka idzie głównie w tłuszcz — zetnij lekko kalorie lub popraw sen”_.
     - Spadek codziennych kroków (NEAT) > 20% po ciężkich treningach → sygnał nieświadomej kompensacji.

---

## 5. Warstwa MCP (`@boberstack/capability` na Cloudflare)

- **Odczyt i diagnoza:** `body_os.get_daily_cockpit`, `body_os.diagnose_period` _(główne narzędzie kompozytowe — w 1 wywołaniu zwraca trendy, anomalie, korelacje i kontekst treningu)_, `body_os.get_biomarker_series`, `body_os.get_tag_correlations`, `body_os.get_body_and_labs`, `body_os.get_training_load`, `body_os.get_experiment_report`.
- **Zapis i akcje:** `body_os.log_daily_context`, `body_os.log_body_measurement`, `body_os.log_lab_results` _(wrzucasz PDF badań do AI → agent zapisuje ustrukturyzowane markery)_, `body_os.start_experiment`, `body_os.log_experiment_adherence`, `body_os.log_strength_session`, `body_os.sync_telemetry_now`.

---

## 6. Design System & Makiety

System wizualny oparty o referencję Gestalt (`Newsreader` + `Geist` + atmosferyczne tła `Dawn / Mist / Dusk` + karty `#FDFDFF` o promieniu `30px` + pływające szkło iOS) opisany jest w osobnym dokumencie [design-system.md](./design-system.md) gotowym pod **Paper Design** oraz `packages/ui` / Uniwind.
