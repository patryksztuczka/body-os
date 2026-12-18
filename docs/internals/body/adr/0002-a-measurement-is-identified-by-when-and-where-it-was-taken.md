# A measurement is identified by when and where it was taken

**Status:** accepted, 2026-12-06.

The iPhone app syncs Weigh-ins from Apple Health again and again, and an AI assistant may retry a call it is unsure went through. Neither may duplicate a measurement.

Every write is keyed by what the measurement is, not by an id a client invents: a Weigh-in by the User and the time it was taken, a Circumference by the User, the Day and the Body Site, a Lab Panel by the User and the Day, and a Lab Result by its Lab Panel and Biomarker. Logging one again replaces the stored values. A Lab Panel logged again for the same Day keeps its lab, note and PDF key unless the new call gives them, so an assistant can log one report in parts.

## Consequences

- Two Weigh-ins taken at the same instant are the same Weigh-in.
- A second blood draw on the same Day lands in the same Lab Panel.
- No Apple Health sample id is stored. A sample whose time changes in Apple Health arrives as a new Weigh-in.
- Syncing an Apple Health Weigh-in again does not undo its Correction, and a manual Weigh-in within 2 hours of one is refused ([0003](0003-apple-health-owns-a-weighing.md)).

## Considered options

- An Apple Health sample id as the key: rejected, a manual Weigh-in has none, and the time already names the reading.
