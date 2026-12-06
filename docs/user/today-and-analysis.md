# Dziś i analiza okresu

body-os odpowiada na dwa pytania: jak Twój organizm stoi dziś i co działo się w ostatnich tygodniach. Obie odpowiedzi liczy na bieżąco z danych z zegarka i [check-inów](check-in.md), więc świeża synchronizacja albo nowy check-in od razu je zmienia. Na razie pyta o nie [asystent AI](ai-assistants.md).

## Dziś

Zapytaj asystenta na przykład: „Jak dziś stoję?” albo „Jak wyglądał wtorek?”. Bez daty dostaniesz dzisiejszy dzień.

Odpowiedź zawiera:

- **Ocenę dnia**: W normie, Uwaga albo Odchylenie, z krótkim tytułem i jednym zdaniem wyjaśnienia.
- **Trzy fakty**: sen, stres nocny i tętno spoczynkowe, każdy porównany z Twoją 60-dniową normą. Gdy zegarek czegoś nie zmierzył, zobaczysz „Brak pomiaru”, a nie szacunek. Dopóki norma ma mniej niż 7 dni pomiarów, zobaczysz „Zbieramy Twoją normę”.
- **Wnioski** z filarów Zdrowie i Samopoczucie, najpoważniejszy pierwszy, każdy z jedną sugestią. Filary Trening i Sylwetka dojdą, gdy body-os zacznie je oceniać.
- **Check-in**: czy zapisałeś już check-in na ten dzień i co w nim jest.
- **Eksperymenty**, które tego dnia trwają: który to dzień eksperymentu i czy zapisałeś już, że trzymasz się planu.
- **Pokaż liczby**: każdy sygnał z wartością, Twoją normą, odchyleniem i liczbą dni, z których norma powstała.
- **Ostatnie 7 dni**: dla każdego dnia, jaka część danych jest kompletna i jaka była ocena.

Sygnały nocne dnia pochodzą z nocy, która kończy się rano tego dnia.

## Analiza okresu

Poproś asystenta o analizę, na przykład: „Co się działo przez ostatnie dwa tygodnie?” albo „Przeanalizuj wrzesień”. Bez dat bierze 14 ostatnich dni. Najdłuższy okres to 366 dni.

W jednej odpowiedzi asystent dostaje:

- ocenę całego okresu i krótkie podsumowanie,
- trend każdego sygnału: średnią z okresu, ostatni pomiar i porównanie z 60 dniami sprzed okresu,
- wnioski z okresu, pogrupowane, z dniami, w których się pojawiły,
- [wzorce](patterns-and-experiments.md#wzorce) z tego okresu i tagi, którym brakuje jeszcze nocy do porównania,
- podsumowanie check-inów: w ilu dniach je zapisałeś, najczęstsze tagi i średnią energię i bolesność,
- wyniki eksperymentów, które trwały w tym okresie.

Trend porównuje okres z 60 dniami przed jego początkiem. Jeśli w tych 60 dniach jest mniej niż 7 dni z pomiarem, dostaniesz „za mało danych” zamiast porównania.
