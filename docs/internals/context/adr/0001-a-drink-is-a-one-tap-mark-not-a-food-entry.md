# A Drink is a one-tap mark in Context, not a Food Entry

**Status:** accepted, 2026-12-07.

The User wants to note a coffee, a beer or a glass of water in one tap from the Jedzenie screen. Nutrition already knows how to log anything drunk: a Food Entry with a Product, an Amount and a Nutrition Snapshot. That is a search, a portion and a calorie count for something the User only wants to mark, and it would make every coffee a Product the User has to pick first.

A Drink is its own record in Context: a Drink Kind (coffee, alcohol or water), a Drunk At with the phone's offset as in Nutrition ADR 0007, and an id the phone picks so a resent tap stores it once. It carries no product, amount or calories and never counts towards a Food Day's Intake. Water counts in glasses against one Water Goal. The Jedzenie screen only shows the card; Nutrition reads nothing from it.

## Consequences

- The calories of a latte or a beer are not in the Day. A User who wants them logs a Food Entry as before.
- A Drink is not a Tag and does not fill the Check-in. Diagnostics may later read Drinks with their time, for caffeine late in the day for example, through Context's service.
- Drinks need the api: the phone's Food Journal (Nutrition ADR 0009) does not queue them.

## Considered options

- A Food Entry from a "coffee" Product: needs a portion and a Product per drink, and a calorie number the User never asked for.
- Daily counters on one row per Day: an undo or a changed time would rewrite the row, and a counter has no time to compare with the Night.
