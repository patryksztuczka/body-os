# Ciało i badania krwi

body-os zbiera ważenia z wagi, obwody z centymetra i wyniki badań krwi. Z ważeń liczy trend wagi i zmianę tygodniową, z obwodów WHtR i tkankę tłuszczową (US Navy), a każdy wynik krwi ocenia względem zakresu laboratoryjnego i zakresu optymalnego.

## Zapisz pomiary

Na razie zapisujesz je przez asystenta AI ([Łączenie asystenta AI](ai-assistants.md)):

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
