# Trening siłowy

body-os zapisuje Twoje treningi na siłowni: ćwiczenia, serie (`kg × powt @ RIR`) i szablony, z których trenujesz. Z tych serii liczy e1RM każdego ćwiczenia i tygodniowe serie robocze na partię. Trening zapiszesz w zakładce **Trening** w aplikacji na iPhone'a albo przez asystenta AI ([Łączenie asystenta AI](ai-assistants.md)).

## Zapisz trening w aplikacji

1. W zakładce **Trening** stuknij **Start na telefonie** przy zaplanowanym treningu, **Start** przy szablonie albo **Trening bez planu** i dodaj ćwiczenia przez **Dodaj ćwiczenie**.
2. Przy każdej serii wpisz ciężar i powtórzenia, a pod **RIR** wybierz, ile powtórzeń zostało Ci w zapasie. Tam też oznaczysz serię jako **Rozgrzewka** albo ją usuniesz.
3. Stuknij kafelek z numerem serii, żeby ją potwierdzić. Puste pole bierze wartość z poprzedniego wyniku tej serii, widoczną jako podpowiedź. Potwierdzoną serię możesz poprawić: zostaje potwierdzona, dopóki ciężar i powtórzenia są poprawne.
4. Stuknij **Zakończ i zapisz**. Zapisują się tylko potwierdzone serie, a serie robocze w tygodniu od razu się przeliczają.

Trwający trening zapisuje się na telefonie po każdej zmianie, więc wróci, nawet gdy aplikacja się zamknie. Bez zasięgu zakończony trening czeka na telefonie i wysyła się sam, gdy wróci sieć i aplikacja jest otwarta. Nad kalendarzem widzisz, ile treningów czeka i dlaczego.

Na górze zakładki widzisz sygnał regeneracji z dzisiejszych danych z zegarka. Gdy regeneracja jest obniżona, podpowiada, żeby utrzymać ciężar i zrobić o 25–30% mniej serii roboczych. Jeśli masz na dziś trening w planie, przycisk **Dostosuj dzisiejszy trening (-25% serii)** zrobi to za Ciebie.

## Zapisz trening przez asystenta

Powiedz asystentowi, co zrobiłeś, na przykład: „Dziś przysiad: rozgrzewka 60 × 8, potem 3 serie 100 × 5 @ RIR 2”. Asystent dobierze ćwiczenia z katalogu i zapisze trening z datą dnia. Seria bez podanego RIR liczy się tak, jakby była do upadku.

## Zaplanuj trening

**Kalendarz** pokazuje tydzień, a po stuknięciu **Miesiąc** cały miesiąc. Kropki pod dniem mówią, co w nim jest: trening zrobiony, szkic z zegarka, trening wysłany na zegarek albo tylko zaplanowany.

1. Wybierz dzień i stuknij **Zaplanuj trening**.
2. Weź szablon albo zacznij **Od zera**. Nazwę i ćwiczenia możesz zmienić tylko dla tego treningu.
3. Ustaw powtarzanie: co tydzień albo co 2 tygodnie, najwyżej przez rok.
4. Stuknij **Zapisz w planie**.

Przy każdym ćwiczeniu zobaczysz proponowany ciężar. Zielona strzałka znaczy, że jest większy niż ostatnio.

Pod **Opcje** przesuniesz trening na inny dzień, zmienisz jego ćwiczenia, zastosujesz wariant lżejszy, pominiesz go albo usuniesz. Przesuwając, zmieniając lub usuwając trening, który się powtarza, wybierasz **Tylko ten** albo **Ten i następne**. Pominięcie i wariant lżejszy dotyczą zawsze jednego dnia.

## Zegarek Garmin

Przycisk **Zegarek** otwiera synchronizację. Ustawisz tam, czy plan wysyła się sam i na ile dni do przodu, a także wyślesz plan i pobierzesz treningi od ręki. Przy treningu, którego Garmin nie przyjął, zobaczysz powód.

**Wyślij na zegarek** przy treningu wysyła od tego dnia wszystko, co jeszcze czeka na wysłanie w ustawionym okresie.

Trening nagrany na zegarku wraca jako szkic. Szkic nie liczy się do serii w tygodniu, dopóki go nie potwierdzisz. W aplikacji sprawdzisz, czego w nim brakuje, a potwierdzisz go na razie przez asystenta AI.

## Szablony

Szablon to zapisany plan treningu: ćwiczenia po kolei, a przy każdym serie, zakres powtórzeń, serie rozgrzewkowe, przerwa i ciężar. Ciężar może rosnąć sam (**Progresja**) albo zostać taki, jaki wpiszesz (**Stały ciężar**).

W części **Szablony** założysz szablon przyciskiem **Nowy szablon**, a ołówkiem zmienisz istniejący. Na dole widzisz podgląd zegarka: ile kroków zajmie trening (zegarek mieści 50) i które ćwiczenia nie mają odpowiednika Garmina. Docelowy RIR nowych ćwiczeń to 2, inny ustawisz przez asystenta. Treningi zapisane wcześniej z usuniętego szablonu zostają.

## Katalog ćwiczeń

W części **Ćwiczenia** szukasz po polskiej albo angielskiej nazwie, partii i sprzęcie. Gwiazdka dodaje ćwiczenie do ulubionych. Po stuknięciu ćwiczenia zobaczysz szacowane 1RM z 12 tygodni, najlepszą serię, ostatnie serie i nazwy, pod którymi zna je zegarek.

Własne ćwiczenie dodasz przyciskiem **Nowe**, z partią główną i partiami pomocniczymi. Żeby dało się je wysłać na zegarek, wybierz mu odpowiednik Garmina. Dwa ćwiczenia nie mogą mieć tej samej nazwy, bez względu na wielkość liter.

## Jak liczymy

- **e1RM** to szacowany maksymalny ciężar na jedno powtórzenie: ciężar × (1 + (powtórzenia + RIR) / 30). Liczą się tylko serie robocze, a w treningu brana jest najlepsza z nich.
- **Serie robocze w tygodniu**: każda seria robocza to jedna seria dla partii głównej ćwiczenia i pół serii dla każdej partii pomocniczej. Serie rozgrzewkowe się nie liczą. Tydzień trwa od poniedziałku do niedzieli.
- **Poprzedni wynik** ćwiczenia to serie z ostatniego treningu, w którym je robiłeś, z najlepszym e1RM.
