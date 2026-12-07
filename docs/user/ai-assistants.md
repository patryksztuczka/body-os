# Łączenie asystenta AI

Asystent AI, który obsługuje MCP, na przykład Claude, Claude Code albo Cursor, może działać w Twoim imieniu. Potrafi sprawdzić, na jakim koncie działa, prowadzić Twój [codzienny check-in](check-in.md), zapisywać i odczytywać ważenia, obwody i badania krwi ([Ciało i badania krwi](body.md)), zapisywać i czytać Twoje treningi siłowe ([Trening siłowy](training.md)), prowadzić dziennik jedzenia i cel oraz zapisywać kawę, alkohol i wodę ([Jedzenie](nutrition.md)), szukać wzorców w Twoich nocach i prowadzić eksperymenty ([Wzorce i eksperymenty](patterns-and-experiments.md)) oraz powiedzieć, jak stoisz dziś i co działo się w wybranym okresie ([Dziś i analiza okresu](today-and-analysis.md)).

Gdy pytasz o ogólny obraz, na przykład „Jak mi idzie?”, asystent dostaje analizę okresu w jednym kroku: trendy, wnioski, wzorce, check-iny i eksperymenty naraz.

## Połącz

Strona główna BodyOS w przeglądarce pokazuje adres serwera MCP i instrukcję dla każdego asystenta. Nie trzeba się na niej logować.

1. Wybierz swojego asystenta: **Claude**, **Claude Code**, **Cursor** albo **Inny klient**.
2. Skopiuj adres, polecenie albo konfigurację przyciskiem **Kopiuj** i dodaj BodyOS w asystencie tak, jak mówią trzy kroki na stronie.
3. Asystent otworzy BodyOS w przeglądarce. Zaloguj się.
4. BodyOS pokaże, który asystent prosi o dostęp i co będzie mógł zrobić. Wybierz **Zezwól**.

Przeglądarka wróci wtedy do asystenta. Działa on jako Ty i widzi tylko Twoje dane.

Inny klient MCP połączy się, jeśli obsługuje zdalne serwery typu Streamable HTTP i logowanie przez OAuth.

Przy zadaniu z kilkoma krokami asystent może napisać krótki program i uruchomić go narzędziem `execute`, zamiast wywoływać każde narzędzie po kolei. Program działa w piaskownicy bez dostępu do niczego poza Twoimi danymi i zatrzymuje się po 10 sekundach.

## Odmów

Wybierz **Odmów** na tym samym ekranie. Asystent nic nie dostaje i wraca tam, skąd zaczął.

## Warto wiedzieć

- Prośba o połączenie jest ważna przez 10 minut. Jeśli BodyOS mówi, że wygasła, zacznij od nowa w asystencie.
- Logowanie pojawia się tylko w trakcie łączenia asystenta. Jak się logować, opisuje [Logowanie](sign-in.md).
