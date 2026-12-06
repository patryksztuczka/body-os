# e1RM is the Epley estimate on reps plus RIR

**Status:** accepted, 2026-12-06.

Training measures strength progress by the e1RM of an Exercise over Strength Sessions, so one formula has to turn any Set into an estimated one-rep max. The User rarely trains to failure: a Set of 5 at RIR 2 and a Set of 7 at RIR 0 at the same Load say the same thing about strength, and a formula on reps alone would rank the first one lower.

e1RM is Load × (1 + (reps + RIR) / 30), the Epley formula applied to the reps the User could have done. A Set with reps plus RIR of 1 gives the Load itself. A Set logged without RIR counts as taken to failure. The result is rounded to 0.1 kg. Only Working Sets have an e1RM; Warm-up Sets count toward nothing. An Exercise's e1RM in one Strength Session is the best of its Working Sets there.

## Consequences

- Every e1RM is derived when it is read, never stored, so changing the formula changes the whole history at once and needs no migration.
- A Set without RIR gives a lower e1RM than the same Set with RIR, so a User who stops logging RIR sees an apparent drop in strength.
- Epley drifts above about 12 reps to failure; Sets that long give a rough estimate.

## Considered options

- Brzycki: undefined at 37 reps and lower than Epley above 10; no better fit for the rep ranges the User trains in.
- Epley on reps alone, ignoring RIR: ranks a Set left short of failure below a grinder at the same Load.
- An RPE table (Tuchscherer): needs RPE, which the User does not log; RIR is the glossary's scale.
