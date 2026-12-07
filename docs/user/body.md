# Ciało i badania krwi

body-os zbiera ważenia z wagi, obwody z centymetra i wyniki badań krwi. Z ważeń liczy trend wagi i zmianę tygodniową, z obwodów WHtR i tkankę tłuszczową (US Navy), a każdy wynik krwi ocenia względem zakresu laboratoryjnego i zakresu optymalnego.

## W aplikacji na iPhonie

Zakładka **Ciało** ma dwa widoki.

**Waga i obwody** pokazuje trend wagi z wykresem, zmianę tygodniową i ostatnie ważenie, a pod nimi:

- **Apple Health**: stuknij „Synchronizuj”, żeby pobrać ważenia z ostatniego roku, które Mi Fitness zapisało z wagi Xiaomi S400. Za pierwszym razem iPhone zapyta o dostęp do wagi w Zdrowiu. Na urządzeniu bez Apple Health, na przykład w symulatorze bez danych, aplikacja powie, że nie ma czego pobrać.
- **Ważenie ręczne**: wpisz wagę, na przykład 82,4. Zapisze się sama po chwili, z bieżącą godziną. Poprawka zmienia to samo ważenie, a nie dodaje drugiego.
- **Obwody**: wpisz talię i dowolne obwody kontrolne, a aplikacja zapisze je po chwili na dziś i pokaże WHtR oraz tkankę tłuszczową (US Navy).
- **Dane ciała**: wzrost i płeć (♂ albo ♀), potrzebne do WHtR i US Navy. Zapisują się same.

**Krew** pokazuje każde badanie krwi od najnowszego. Przy każdym markerze widać wynik, pasek z zakresem optymalnym (zielony) i laboratoryjnym oraz ocenę: „Optymalnie”, „Poza optimum”, „Poza normą” albo „W normie lab.”, gdy marker nie ma zakresu optymalnego.

## Zapisz pomiary przez asystenta AI

Wszystko to zapiszesz też przez asystenta AI ([Łączenie asystenta AI](ai-assistants.md)), a badania krwi na razie tylko tak:

- **Dane ciała**: podaj asystentowi wzrost i płeć. Bez nich nie policzy WHtR ani tkanki tłuszczowej (US Navy).
- **Ważenie**: podaj wagę i godzinę. Pomiar BIA z wagi (tkanka tłuszczowa, mięśnie, woda) zostaje tylko jako notatka.
- **Obwody**: podaj dzień i obwód talii, szyi, bioder, klatki, ramienia lub uda. Do tkanki tłuszczowej (US Navy) potrzebna jest talia i szyja, a u kobiety także biodra.
- **Badanie krwi**: wrzuć asystentowi PDF z wynikami i poproś o zapisanie. Asystent zapisze każdy marker z jednostką i zakresem laboratoryjnym.

## Warto wiedzieć

- Ważenie z tą samą godziną albo obwód z tym samym dniem zastępuje poprzedni, więc ponowna synchronizacja niczego nie dubluje.
- Badanie krwi z tego samego dnia dopisuje się do już zapisanego; marker zapisany drugi raz zastępuje poprzedni.
- HOMA-IR body-os liczy sam, gdy badanie ma glukozę i insulinę na czczo.
- Zakres optymalny jest węższy niż laboratoryjny. Wynik w zakresie laboratoryjnym znaczy „nie choruję”, a nie „jestem zdrowy”.
- Trend wagi wygładza wahania wody z jednego dnia. Decyzje opieraj na nim, nie na pojedynczym ważeniu.
