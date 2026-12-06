# Logowanie

BodyOS ma jedno konto, Twoje. W przeglądarce logujesz się tylko wtedy, gdy łączysz asystenta AI: asystent sam otwiera stronę logowania ([Łączenie asystenta AI](ai-assistants.md)). Aplikacja na iPhone'a loguje się tym samym kontem.

## Zaloguj się

Podaj e-mail i hasło swojego konta albo wybierz **Google** lub **GitHub**. Te dwa przyciski pojawiają się tylko wtedy, gdy BodyOS jest do nich skonfigurowany.

Nad formularzem widać, że asystent prosi o dostęp. Po zalogowaniu BodyOS od razu pyta o zgodę dla tego asystenta.

## Warto wiedzieć

- W BodyOS nie założysz nowego konta ani nie zresetujesz hasła w przeglądarce. Konto i nowe hasło ustawia się poleceniem `pnpm cli user create` albo `pnpm cli user set-password` ([development](../operations/development.md#users)).
- Sesja nie trwa wiecznie. Gdy wygaśnie w trakcie łączenia, BodyOS poprosi o ponowne logowanie i wróci tam, gdzie było.
