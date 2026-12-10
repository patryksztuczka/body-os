# Session Perceived Exertion and optional RIR decide plateau detection

**Status:** accepted, 2026-12-10.

The plateau rule fired when e1RM did not grow over 3 Strength Sessions in a row at an average RIR of 1.5 or less. The watch records no RIR, so for a User who logs by watch the rule could never fire. The watch does ask how hard the whole workout was.

A Strength Session gets an optional Perceived Exertion from 1 to 10, and RIR stays optional on each Set. For each Exercise the rule uses the best evidence its latest Strength Sessions have:

1. All of the last 3 have RIR: each must average 1.5 or less, as before.
2. Otherwise, all of the last 3 have a Perceived Exertion: each must be 7 or more.
3. Otherwise, effort is unknown and the rule needs 4 Strength Sessions without growth, not 3.

No growth means that no later Strength Session beats the first one of the window.

## Consequences

- Cases 2 and 3 compare e1RM computed without RIR. RIR raises e1RM (Training ADR 0001), so without this a User who moves from logging RIR to logging by watch would look stalled. The e1RM shown as evidence there can be lower than the one on the progress chart.
- Perceived Exertion rates the whole Strength Session, so one hard Exercise can make an easy one look hard.
- A Perceived Exertion below 7 in case 2 stops the rule, even after a longer stall.

## Considered options

- Turning Perceived Exertion into RIR for each Set: invents a precision the rating does not have.
- Treating a missing RIR as failure: an easy week on the watch would be reported as a plateau.
