# Body

The body's shape and blood. Body keeps the Weigh-ins, Circumferences and Lab Panels a User records, and derives the Weight Trend and the body-fat estimates from them. It does not read the scale itself: the iPhone app reads Apple Health and hands Body the Weigh-ins.

## Language

### Weight

**Weigh-in**:
One reading from the scale, with the time it was taken. Weigh-ins reach Body from Apple Health, where the scale's own app writes them, or are typed in by hand as a manual Weigh-in. Apple Health owns a weighing: within 2 hours of an Apple Health Weigh-in, a manual one does not count.
_Avoid_: Weight entry, measurement, scale reading, weighing
_Polski_: Ważenie

**Superseded Weigh-in**:
A manual Weigh-in with an Apple Health Weigh-in at most 2 hours before or after it. It stays stored, but the Weight Trend and the Weekly Change leave it out, because the Apple Health Weigh-in is the same weighing read by the scale.
_Avoid_: Duplicate, hidden Weigh-in, overridden Weigh-in
_Polski_: Ważenie zastąpione

**Correction**:
A new weight the User gives an Apple Health Weigh-in. It replaces the scale's value everywhere Body reads the Weigh-in and survives the next sync; the scale's own value stays stored beside it. The time of an Apple Health Weigh-in cannot be corrected.
_Avoid_: Edit, override, manual fix
_Polski_: Poprawka

**Weight Trend**:
Body weight smoothed with an exponentially weighted moving average, so one day's water swing barely moves it. Every decision about the silhouette reads the Weight Trend, never a single Weigh-in.
_Avoid_: Average weight, smoothed weight, current weight
_Polski_: Trend wagi

**Weekly Change**:
How much the Weight Trend moved in the last week, in kilograms.
_Avoid_: Weight loss rate, delta, pace
_Polski_: Zmiana tygodniowa

**BIA Reading**:
The scale's bioimpedance estimates taken with a Weigh-in: body fat percentage, muscle mass and water. Body keeps them as a side note; no Finding rests on them.
_Avoid_: Body fat (as a fact), body composition, smart-scale data
_Polski_: Pomiar BIA

### Circumferences

**Circumference**:
One tape measurement around one Body Site, in centimetres, on a Day.
_Avoid_: Measurement, girth, size, dimension
_Polski_: Obwód

**Body Site**:
The place a Circumference is taken: waist, neck, hips, chest, arm or thigh.
_Avoid_: Body part, muscle group, location
_Polski_: Miejsce pomiaru

**Waist**:
The Circumference at the navel. It is the home measure of body fat Body trusts most, so the silhouette rules read it next to the Weight Trend.
_Avoid_: Belly, abdomen, stomach
_Polski_: Talia

**Body Profile**:
The User's height and sex, the inputs WHtR and the US Navy Estimate need besides Circumferences.
_Avoid_: Profile, user settings, biometrics
_Polski_: Dane ciała

**WHtR**:
Waist divided by height.
_Avoid_: WHR (waist-to-hip is a different ratio), waist ratio
_Polski_: WHtR

**US Navy Estimate**:
Body fat percentage computed from Waist, neck, hips for a woman, and height with the US Navy formula. It is an estimate from a tape and stays labelled as one.
_Avoid_: Body fat, BF%, fat percentage
_Polski_: Tkanka tłuszczowa (US Navy)

### Blood

**Lab Panel**:
The results of one blood draw on one Day.
_Avoid_: Blood test, lab report, bloodwork, labs
_Polski_: Badanie krwi

**Biomarker**:
One quantity a lab measures in blood, such as ferritin or ApoB, with its unit.
_Avoid_: Marker, test, analyte, parameter, Metric (a Metric is Telemetry's)
_Polski_: Marker

**Lab Result**:
The value of one Biomarker in one Lab Panel, with the Lab Range printed next to it.
_Avoid_: Reading, value, score
_Polski_: Wynik

**Lab Range**:
The range the lab printed as normal for a Lab Result. Being inside it means "not ill", not "healthy".
_Avoid_: Reference range, normal range, norm (the norm is Diagnostics' Baseline)
_Polski_: Zakres laboratoryjny

**Optimal Range**:
The range the product judges a Biomarker against for health. It is usually narrower than the Lab Range and belongs to the Biomarker, not to the lab, so it does not change between Lab Panels.
_Avoid_: Target range, ideal range, healthy range
_Polski_: Zakres optymalny
