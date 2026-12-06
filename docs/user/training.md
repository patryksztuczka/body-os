# Trening siłowy

body-os zapisuje Twoje treningi na siłowni: ćwiczenia, serie (`kg × powt @ RIR`) i szablony, z których trenujesz. Z tych serii liczy e1RM każdego ćwiczenia i tygodniowe serie robocze na partię. Na razie robisz to przez asystenta AI ([Łączenie asystenta AI](ai-assistants.md)); ekran treningu w aplikacji na iPhone'a dojdzie później.

## Zapisz trening

Powiedz asystentowi, co zrobiłeś, na przykład: „Dziś przysiad: rozgrzewka 60 × 8, potem 3 serie 100 × 5 @ RIR 2”. Asystent dobierze ćwiczenia z katalogu i zapisze trening z datą dnia. Seria bez podanego RIR liczy się tak, jakby była do upadku.

## Szablony

Szablon to zapisany plan treningu: ćwiczenia po kolei, a przy każdym liczba serii, zakres powtórzeń i docelowy RIR. Poproś asystenta, żeby go założył, zmienił albo usunął. Treningi zapisane wcześniej z usuniętego szablonu zostają.

## Katalog ćwiczeń

Katalog ma gotowe ćwiczenia, a Ty możesz dodać własne, z partią główną i partiami pomocniczymi. Dwa ćwiczenia nie mogą mieć tej samej nazwy, bez względu na wielkość liter.

## Jak liczymy

- **e1RM** to szacowany maksymalny ciężar na jedno powtórzenie: ciężar × (1 + (powtórzenia + RIR) / 30). Liczą się tylko serie robocze, a w treningu brana jest najlepsza z nich.
- **Serie robocze w tygodniu**: każda seria robocza to jedna seria dla partii głównej ćwiczenia i pół serii dla każdej partii pomocniczej. Serie rozgrzewkowe się nie liczą. Tydzień trwa od poniedziałku do niedzieli.
- **Poprzedni wynik** ćwiczenia to serie z ostatniego treningu, w którym je robiłeś, z najlepszym e1RM.
