# Wzorce i eksperymenty

body-os sprawdza, czy to, co zaznaczasz w [check-inie](check-in.md), zmienia Twoje noce, i pozwala zaplanować własny eksperyment, żeby sprawdzić, czy jedna zmiana działa. Obie rzeczy znajdziesz na ekranie **Analiza** w aplikacji na iPhone'a i u [asystenta AI](ai-assistants.md).

## Wzorce

Na ekranie **Analiza** wybierz **Wzorce**. Każdy wiersz pokazuje tag, sygnał, zmianę w procentach i liczbę nocy z tagiem i bez niego. Tagi, którym brakuje jeszcze nocy, są osobno, w sekcji **Zbieram próbę**, bez żadnych wniosków.

Możesz też poprosić asystenta o wzorce, na przykład: „Czy alkohol psuje mi sen?”. Dla każdego tagu porówna noce po dniach z tym tagiem z nocami po dniach, w których zrobiłeś check-in bez niego. Patrzy na stres nocny, HRV, tętno spoczynkowe i czas snu.

Tag z poniedziałku porównuje z nocą z poniedziałku na wtorek. Dni bez check-inu nie liczą się po żadnej stronie, bo nie wiadomo, co się wtedy działo.

Domyślnie bierze 90 ostatnich dni. Możesz podać inny zakres, najdłużej 366 dni.

Wzorzec pojawia się dopiero wtedy, gdy jest co najmniej 7 nocy z tagiem i 7 nocy bez niego. Przy mniejszej liczbie dostaniesz „za mało danych” i liczbę nocy, które już są, a nie wniosek z trzech przypadków. Wzorzec mówi, że dwie rzeczy idą w parze, a nie że jedna powoduje drugą.

## Zacznij eksperyment

Na ekranie **Analiza** wybierz **Eksperyment** i dotknij **Zaplanuj eksperyment**. Opisz zmianę i hipotezę, wybierz czas trwania i sygnały, a potem dotknij **Rozpocznij**. Eksperyment zaczyna się dziś.

Możesz też powiedzieć asystentowi, co zmieniasz, czego się spodziewasz, kiedy zaczynasz i kończysz, i po których sygnałach chcesz to ocenić, na przykład: „Od poniedziałku przez dwa tygodnie bez ekranów po 22:00. Myślę, że wzrośnie mi HRV i spadnie stres nocny”.

- Eksperyment trwa od 7 do 90 dni. Krócej nie da się zebrać 7 nocy do porównania.
- Wybierz od 1 do 6 sygnałów, na przykład HRV, tętno spoczynkowe, stres nocny, czas snu albo kroki.
- Notatka jest opcjonalna.

Możesz prowadzić kilka eksperymentów naraz, ale wtedy trudno powiedzieć, która zmiana coś dała.

## Zapisuj, czy trzymasz się planu

Każdego dnia odpowiedz **Tak** albo **Nie** na karcie eksperymentu na ekranie **Dziś** albo **Analiza**. Na Dziś możesz wybrać wcześniejszy dzień na pasku i uzupełnić go.

Możesz też powiedzieć asystentowi, czy udało Ci się trzymać zmiany, na przykład: „Wczoraj ekrany do północy, nie wyszło”. Możesz dopisać krótką notatkę. Ponowny zapis tego samego dnia zastępuje poprzedni. Dzień musi należeć do okresu eksperymentu.

## Eksperyment z jedzeniem

Dwie zmiany body-os sprawdza sam, z dziennika jedzenia: „kolacja 3 h przed snem” i „białko co najmniej do celu”. Poproś asystenta, żeby zaczął taki eksperyment, na przykład: „Przez dwa tygodnie jem kolację 3 h przed snem, zobaczmy, co z HRV”.

Wtedy nie musisz odpowiadać **Tak** albo **Nie**. Przy kolacji body-os bierze ostatni posiłek dnia i godzinę zaśnięcia z zegarka tej nocy. Przy białku liczy tylko pełne dni, czyli te, które zamknąłeś pytaniem „To wszystko na dziś?”. Twoja odpowiedź liczy się tylko w dni, których dziennik nie rozstrzyga, na przykład gdy zegarek nie zapisał snu.

## Wynik

Na karcie eksperymentu dotknij **Pokaż wynik**, w trakcie albo po zakończeniu. Zakończone eksperymenty są niżej, w sekcji **Zakończone eksperymenty**. Możesz też poprosić o wynik asystenta. Każdy sygnał porównuje z 60 dniami sprzed startu: średnia przed, średnia w trakcie, różnica i zmiana w procentach. Osobno pokazuje dni, w których trzymałeś się planu, jeśli jest ich co najmniej 7.

Sygnały nocne liczą się z nocy po danym dniu, kroki i obciążenie treningowe z tego samego dnia. Wynik pokazuje też, ile dni minęło, ile zapisałeś i w ilu trzymałeś się planu.

Jeśli przed startem albo w trakcie jest mniej niż 7 dni z danymi, wynik mówi „za mało danych” zamiast podawać liczby.

## Zakończ

Eksperyment trwa, dopóki go nie zakończysz. Na karcie eksperymentu dotknij **Zakończ** i wybierz **Ukończony** albo **Przerwany**, albo powiedz to asystentowi. Wynik zostaje dostępny i liczy dni tylko do dnia zakończenia. Zakończonego eksperymentu nie da się wznowić, więc kolejną próbę zacznij jako nowy eksperyment.
