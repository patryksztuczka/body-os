import { CatalogImportStore } from "@body-os/core/nutrition";
import { enumerateDays } from "@body-os/core/telemetry";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import {
  DAY_CLOSED_HINT,
  FoodDayGuidance,
  FoodDayHint,
} from "@body-os/domain/diagnostics/food-day-guidance";
import { PeriodDiagnosis } from "@body-os/domain/diagnostics/period-diagnosis";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Stream } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import { callTool, read, send, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const serve = serveApp(TelemetryProviderUnused);

const TWAROG = "5900820000165";

const FULL_DAYS = enumerateDays({ from: Day.make("2026-11-01"), to: Day.make("2026-11-07") });

const request = (method: "POST" | "PUT", path: string, body?: Json) =>
  new Request(`http://localhost/api${path}`, {
    method,
    headers: { cookie: "session=alice", "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const entryId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const layerCatalog = Layer.effectDiscard(
  Effect.gen(function* () {
    const store = yield* CatalogImportStore;

    yield* store.replace(
      Stream.fromIterable(
        [{ barcode: TWAROG, name: "Twaróg półtłusty", calories: 133 }].map(catalogProductRecord),
      ),
    );
  }),
).pipe(Layer.provide(CatalogImportRepository.layer), Layer.provideMerge(layerSeededPostgres));

const seedLowProteinWeek = Effect.gen(function* () {
  const handler = yield* serve;

  const statuses = [
    yield* send(
      handler,
      request("PUT", "/nutrition/nutrition-goal", {
        day: "2026-10-31",
        calories: 2400,
        proteinPerKilogram: 1.8,
        referenceWeight: 83,
      }),
    ),
    yield* send(
      handler,
      request("POST", "/nutrition/food-entries", {
        entries: FULL_DAYS.map((day, index) => ({
          id: entryId(index + 1),
          food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make(TWAROG) }),
          amount: 1000,
          eatenAt: `${day}T13:00:00+01:00`,
        })),
      }),
    ),
  ];

  for (const day of FULL_DAYS) {
    statuses.push(yield* send(handler, request("PUT", `/nutrition/food-days/${day}/closure`)));
  }

  return statuses.map((response) => response.status);
});

describe("Food Findings and Food Day Guidance on Postgres", () => {
  layer(layerCatalog)((it) => {
    it.effect("diagnoses too little protein over MCP from a week of Full Days", () =>
      Effect.gen(function* () {
        const statuses = yield* seedLowProteinWeek;
        const handler = yield* serve;

        const result = yield* read(
          ToolResult(PeriodDiagnosis),
          yield* send(
            handler,
            callTool("Bearer alice-token", "body_os.diagnose_period", {
              from: "2026-11-01",
              to: "2026-11-07",
            }),
          ),
        );

        const lowProtein = result.result.structuredContent.findings.find(
          (finding) => finding.ruleId === "body_composition_low_protein",
        );

        assert.isTrue(statuses.every((status) => status < 300));
        assert.isDefined(lowProtein);
        assert.deepStrictEqual(
          [lowProtein.pillar, lowProtein.severity, lowProtein.days],
          ["body_composition", "watch", ["2026-11-05", "2026-11-06", "2026-11-07"]],
        );
        assert.strictEqual(
          lowProtein.latest.verdict,
          "Białko było poniżej 90% celu w 7 z 7 ostatnich pełnych dni: średnio 100 g wobec celu 150 g (67%).",
        );
      }),
    );

    it.effect("says over MCP that a Full Day counts towards the Expenditure", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const result = yield* read(
          ToolResult(FoodDayGuidance),
          yield* send(
            handler,
            callTool("Bearer alice-token", "body_os.get_food_day_guidance", { day: "2026-11-07" }),
          ),
        );

        const guidance = result.result.structuredContent;

        assert.strictEqual(guidance.day, "2026-11-07");
        assert.isNull(guidance.mealCutoff);
        assert.deepStrictEqual(
          guidance.hint,
          FoodDayHint.cases.DayClosed.make({ text: DAY_CLOSED_HINT }),
        );
      }),
    );
  });
});
