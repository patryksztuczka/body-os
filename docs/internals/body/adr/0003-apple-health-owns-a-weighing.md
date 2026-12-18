# Apple Health owns a weighing

**Status:** accepted, 2026-12-18.

A Weigh-in is keyed by the User and the time it was taken ([0002](0002-a-measurement-is-identified-by-when-and-where-it-was-taken.md)). A manual Weigh-in typed into the iPhone app has minute precision, and the same weighing synced from Apple Health has millisecond precision, so one weighing became two rows: two bars on the chart and a Weigh-in count that was too high.

An Apple Health Weigh-in and a manual Weigh-in at most 2 hours apart, in either direction, are the same weighing, and the Apple Health one wins. The manual one is a Superseded Weigh-in. It stays stored, but the Weight Trend, the Weekly Change and the chart leave it out, and `getBodyAndLabs` lists it in `supersededWeighIns` with the Apple Health Weigh-in that counts instead. Supersession is derived each time Weigh-ins are read, not stored.

Body refuses to save a manual Weigh-in, logged or updated, within 2 hours of an Apple Health Weigh-in that is already stored or arrives in the same request. The refusal, `WeighInCoveredByAppleHealthError`, carries that Apple Health Weigh-in, so the client can offer to correct it instead. A sync that holds only Apple Health Weigh-ins is never refused.

A Correction of an Apple Health Weigh-in changes only its weight. It is kept in its own column, `correctedWeightKg`, which the sync's upsert never writes, so the next sync, which sends the last 365 days again, cannot undo it, and the scale's own value stays stored. The time of an Apple Health Weigh-in is fixed: moving it, or turning it into a manual Weigh-in, fails with `AppleHealthWeighInTimeFixedError`.

## Consequences

- A manual Weigh-in typed before the scale's sync arrives is kept, but stops counting once the Apple Health Weigh-in lands. The User sees nothing duplicated.
- Deleting an Apple Health Weigh-in in body-os makes the manual Weigh-in it superseded count again, with no other write. The next sync brings the Apple Health Weigh-in back, without its Correction, and the manual one stops counting.
- Two weighings at most 2 hours apart, one on the scale and one by hand, count as one.

## Considered options

- Delete the manual Weigh-in when the Apple Health one arrives: rejected, the owner wants every Weigh-in typed in kept.
- Store a `supersededBy` flag on the manual Weigh-in: rejected, it would have to be kept right whenever an Apple Health Weigh-in moves or disappears.
- One Weigh-in per Day: rejected, it loses an evening weighing.
- Let the later write win: rejected, the result would depend on the order of writes, and the sync rewrites every day of the last year.
