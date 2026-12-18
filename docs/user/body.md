# Ciało i badania krwi

body-os zbiera ważenia z wagi, obwody z centymetra i wyniki badań krwi. Z ważeń liczy trend wagi i zmianę tygodniową, z obwodów WHtR i tkankę tłuszczową (US Navy), a każdy wynik krwi ocenia względem zakresu laboratoryjnego i zakresu optymalnego.

## W aplikacji na iPhonie

Zakładka **Ciało** ma dwa widoki.

**Waga i obwody** pokazuje trend wagi z wykresem, zmianę tygodniową i ostatnie ważenie, a pod nimi:

- **Apple Health**: stuknij „Synchronizuj”, żeby pobrać ważenia z ostatniego roku, które Mi Fitness zapisało z wagi Xiaomi S400. Za pierwszym razem iPhone zapyta o dostęp do wagi w Zdrowiu. Na urządzeniu bez Apple Health, na przykład w symulatorze bez danych, aplikacja powie, że nie ma czego pobrać.
- **Ważenie ręczne**: stuknij „Wpisz wagę”, podaj wagę (na przykład 82,4), wybierz dzień i godzinę, a potem zapisz. Żeby poprawić albo usunąć ostatnie ważenie, stuknij „Ostatnie ważenie”. Zmiana wagi, dnia lub godziny nadpisuje ten wpis, a „Usuń ważenie” usuwa go po potwierdzeniu. W ważeniu z Apple Health poprawisz tylko wagę: dzień i godzinę zapisała waga.
- **Obwody**: stuknij „Dodaj pomiar”, wpisz talię i dowolne obwody kontrolne oraz wybierz dzień. Aplikacja policzy WHtR i tkankę tłuszczową (US Navy). Ostatni pomiar poprawisz przyciskiem „Popraw”, a wcześniejsze po stuknięciu wybranego pomiaru w widoku „Historia”. Wyzerowanie pola usuwa ten obwód z danego dnia, zmiana dnia przenosi pomiar, a „Usuń pomiar” usuwa cały pomiar z tego dnia po potwierdzeniu.
- **Dane ciała**: stuknij „Zmień”, żeby ustawić wzrost i płeć potrzebne do WHtR i US Navy.

**Krew** pokazuje każde badanie krwi od najnowszego. Przy każdym markerze widać wynik, pasek z zakresem optymalnym (zielony) i laboratoryjnym oraz ocenę: „Optymalnie”, „Poza optimum”, „Poza normą” albo „W normie lab.”, gdy marker nie ma zakresu optymalnego.

## Zapisz pomiary przez asystenta AI

Wszystko to zapiszesz też przez asystenta AI ([Łączenie asystenta AI](ai-assistants.md)), a badania krwi na razie tylko tak:

- **Dane ciała**: podaj asystentowi wzrost i płeć. Bez nich nie policzy WHtR ani tkanki tłuszczowej (US Navy).
- **Ważenie**: podaj wagę i godzinę. Pomiar BIA z wagi (tkanka tłuszczowa, mięśnie, woda) zostaje tylko jako notatka.
- **Obwody**: podaj dzień i obwód talii, szyi, bioder, klatki, ramienia lub uda. Do tkanki tłuszczowej (US Navy) potrzebna jest talia i szyja, a u kobiety także biodra.
- **Badanie krwi**: wrzuć asystentowi PDF z wynikami i poproś o zapisanie. Asystent zapisze każdy marker z jednostką i zakresem laboratoryjnym.

## Warto wiedzieć

- Ważenie z Apple Health wygrywa z ręcznym. Jeśli w ciągu 2 godzin przed albo po ręcznym ważeniu jest ważenie z Apple Health, to jest to samo ważenie: trend wagi i wykres liczą tylko to z Apple Health, a ręczne zostaje zapisane, ale się nie liczy.
- Aplikacja nie zapisze ręcznego ważenia w ciągu 2 godzin od ważenia z Apple Health. Zamiast tego pokaże ważenie z wagi i przycisk „Popraw ważenie z Apple Health”.
- Poprawiona waga ważenia z Apple Health zostaje po kolejnych synchronizacjach, a body-os pamięta też wartość z wagi.
- Ponowna synchronizacja niczego nie dubluje: ważenie z tą samą chwilą pomiaru zastępuje poprzednie, a obwód z tym samym dniem zastępuje poprzedni.
- Badanie krwi z tego samego dnia dopisuje się do już zapisanego; marker zapisany drugi raz zastępuje poprzedni.
- HOMA-IR body-os liczy sam, gdy badanie ma glukozę i insulinę na czczo.
- Zakres optymalny jest węższy niż laboratoryjny. Wynik w zakresie laboratoryjnym znaczy „nie choruję”, a nie „jestem zdrowy”.
- Trend wagi wygładza wahania wody z jednego dnia. Decyzje opieraj na nim, nie na pojedynczym ważeniu.
