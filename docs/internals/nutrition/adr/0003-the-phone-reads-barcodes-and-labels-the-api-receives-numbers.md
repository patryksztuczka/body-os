# The phone reads Barcodes and labels; the api receives numbers

**Status:** accepted, 2026-12-06.

Logging food by hand is slow enough that people stop. The Barcode Scan and the Label Scan make it fast, and both need something to turn camera frames into a number. The api could take photos and send them to a vision or language model, but that puts a paid, non-deterministic model and its key on the server, adds a network round trip while the User holds a package up to the camera, and fails without signal. The iPhone already reads both on the device: VisionKit's `DataScannerViewController` reads EAN and UPC barcodes, and Vision's text recognition reads a nutrition table in Polish, live.

Both scans run on the phone, in a local Expo module (`apps/mobile/modules/food-scanner`, next to `apple-health`). The Barcode Scan sends the api a Barcode. The Label Scan turns recognised lines into Nutrition Values with a parser written as a pure TypeScript function, and a value leaves the scanner only as a Confirmed Field, read the same in several frames in a row. What reaches the api is a Barcode and Nutrition Values, the same as a form the User typed in, and the api runs the same Consistency Check on them. No photo leaves the phone.

The api has no language model. Describing a meal in words ("dwa jajka i tost") is out of scope for the app. An AI assistant connected over MCP can still do it: it searches with Food Search and logs Food Entries through the same contracts, and the model is the assistant's own.

## Consequences

- The scanners work on iPhone only and need a physical device for the camera. On the simulator the User types the Barcode by hand.
- A label the parser cannot read gives empty fields, never a guess. Improving it means adding real label texts to the parser's fixtures.
- The module is ours to maintain across iOS releases, which is the cost of not adding `expo-camera` as a dependency.

## Considered options

- Photos sent to a vision model from the api: rejected for cost, latency, offline failure and answers that change between runs.
- OCR on the server: the same round trip and offline failure, and one photo instead of many frames to confirm a value against.
- `expo-camera` with its barcode reader: a new dependency, and it does not read text, so the label still needed a native module.
