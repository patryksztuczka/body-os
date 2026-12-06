# Łączenie asystenta AI

Możesz pozwolić asystentowi AI, który obsługuje MCP, takiemu jak Claude czy Cursor, działać w Twoim imieniu. Potrafi sprawdzić, na jakim koncie działa, prowadzić Twój [codzienny check-in](check-in.md), zapisywać i odczytywać ważenia, obwody i badania krwi ([Ciało i badania krwi](body.md)) zapisywać i czytać Twoje treningi siłowe ([Trening siłowy](training.md)) szukać wzorców w Twoich nocach i prowadzić eksperymenty ([Wzorce i eksperymenty](patterns-and-experiments.md)) oraz powiedzieć, jak stoisz dziś i co działo się w wybranym okresie ([Dziś i analiza okresu](today-and-analysis.md)). Kolejne narzędzia body-os dojdą tutaj, gdy powstaną.

Gdy pytasz o ogólny obraz, na przykład „Jak mi idzie?”, asystent dostaje analizę okresu w jednym kroku: trendy, wnioski, wzorce, check-iny i eksperymenty naraz.

## Połącz

1. Po zalogowaniu aplikacja pokazuje adres serwera MCP. Wybierz **Kopiuj** i dodaj go w asystencie jako zdalny serwer MCP.
2. Asystent otworzy aplikację w przeglądarce. Zaloguj się, jeśli jeszcze nie jesteś zalogowany.
3. Aplikacja pokaże, który asystent prosi o dostęp i co będzie mógł zrobić. Wybierz **Zezwól**.

Przeglądarka wróci wtedy do asystenta. Działa on jako Ty i widzi tylko Twoje dane. Asystenci, którym dałeś zgodę, są wymienieni po zalogowaniu, z datą zgody.

Przy zadaniu z kilkoma krokami asystent może napisać krótki program i uruchomić go narzędziem `execute`, zamiast wywoływać każde narzędzie po kolei. Program działa w piaskownicy bez dostępu do niczego poza Twoimi danymi i zatrzymuje się po 10 sekundach.

## Odmów

Wybierz **Odmów** na tym samym ekranie. Asystent nic nie dostaje i wraca tam, skąd zaczął.

## Warto wiedzieć

- Prośba o połączenie jest ważna przez 10 minut. Jeśli aplikacja mówi, że wygasła, zacznij od nowa w asystencie.
- Zacznij od **Zaloguj się**, nie od **Załóż konto**. Jeśli założysz konto w trakcie łączenia, potwierdź e-mail, a potem połącz się jeszcze raz z poziomu asystenta.
