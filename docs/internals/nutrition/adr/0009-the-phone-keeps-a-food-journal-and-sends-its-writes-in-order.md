# The phone keeps a Food Journal and sends its writes in order

**Status:** accepted, 2026-12-07.

The User logs food in a shop, a basement or a plane. Nutrition ADR 0002 made that possible on the server side: a Food Entry carries its own Nutrition Snapshot and an id the phone picks, so a resent log stores the entry once. The phone still needs somewhere to keep the Day and the changes it has not sent, and a rule for the order and the failures of what it sends.

The phone keeps a Food Journal in SQLite, one database per User. It holds the last fetched copy of each Food Day, Recent Foods, Favourites, Personal Products, Recipes and the Nutrition Goals, and a queue of Journal Writes. The Day on screen is always the saved Day with the queued Journal Writes applied by the same domain functions the server uses (`loggedEntryOf`, `withChanges`, `movedTo`, `foodDayOf`), so Intake and Remaining are right before anything is sent.

Every change to a Day is a Journal Write: logging Food Entries, changing or deleting one, moving a Meal, closing and reopening a Food Day. Reopening and moving a Meal are queued like the rest, because a later Journal Write depends on them: an entry logged offline after an offline reopen must reach a Day that is open, and a Meal moved offline must move the entries the phone shows in it. Moving a Meal is safe to resend: the server shifts the Meal by the difference to a time, so sending it twice lands it at the same time.

While the queue holds anything, a new change joins the queue even when the api answers, so the api sees the changes in the order the User made them. The queue is sent one Journal Write at a time, oldest first. Two edits fold before sending: deleting a Food Entry whose log is still queued drops the log, and a change to an entry whose log is the last queued write folds into that log.

A Journal Write fails in one of two ways:

- **Transient**: the api cannot be reached, answers 5xx, times out, or the session expired. The write stays at the head of the queue and is sent again after 2 s, doubling up to 1 min, and at once when the phone comes back online.
- **Permanent**: the api answers with a domain error (`FoodDayClosedError`, `FoodEntryNotFoundError`, `MealNotFoundError`, `EatenAtOutsideDayError`, `FoodDayEmptyError`). The write becomes a Rejected Write: it leaves the queue, the app tells the User, and the writes after it are sent. A permanent failure is never retried, so a Day closed on another device does not stall the queue.

The phone checks the same domain rules before it queues a change, against the Day it shows, so most permanent failures are refused at once, as they are online.

The Food Journal lives in `@body-os/client-runtime` as a decorator of `NutritionClient` behind two ports, `FoodJournalStore` and `Connectivity`. The mobile app provides them with expo-sqlite and expo-network. The SQL stays in the app's adapter, and the web app runs without a Food Journal.

## Consequences

- A Day the phone never fetched shows the Journal Writes on top of an empty Day with the Nutrition Goal in force.
- A write the api stored whose reply was lost is sent again; the server's idempotency (Nutrition ADR 0002) keeps one copy.
- The Catalog is not on the phone. Offline, search finds the User's own Foods and the Catalog Products they have eaten, and an unknown Barcode waits for the network.
- A 4xx the client cannot decode counts as transient and keeps the queue waiting.

## Considered options

- Send each write as it happens and keep only failed ones: the api would see an offline add after a later online one, and an edit could reach the api before its add.
- A background task outside the app: iOS gives it no guaranteed time, and the queue is short; it is sent when the app runs.
- Keep the Food Journal in AsyncStorage as JSON: no transactions, so a crash between taking a write off the queue and saving the Day loses the change, and no search over the User's Foods.
