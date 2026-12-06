import { CatalogImportStore } from "@body-os/core/nutrition";
import { enumerateDays } from "@body-os/core/telemetry";
import { CatalogImportRepository } from "@body-os/database/catalog-import";
import { catalogProductRecord } from "@body-os/database/testing";
import { EnergyBalance, EnergyExpenditure } from "@body-os/domain/diagnostics/energy-balance";
import { Barcode } from "@body-os/domain/nutrition/catalog-product";
import { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, layer } from "@effect/vitest";
import { Effect, Layer, Schema, Stream } from "effect";

import { layerSeededPostgres, serveApp, TelemetryProviderUnused } from "../testing/app.ts";
import type { SessionCookie } from "../testing/app.ts";
import { callTool, read, send, ToolResult } from "../testing/mcp.ts";
import type { Json } from "../testing/mcp.ts";

const serve = serveApp(TelemetryProviderUnused);

const TWAROG = "5900820000165";

const WINDOW = enumerateDays({ from: Day.make("2026-11-01"), to: Day.make("2026-11-28") });

const FULL_DAYS = WINDOW.slice(0, 15);

const WEIGH_IN_DAYS = ["2026-10-25", ...WINDOW.filter((_, index) => index % 3 === 0)];

const request = (
  cookie: SessionCookie,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: Json,
) =>
  new Request(`http://localhost/api${path}`, {
    method,
    headers: { cookie, "content-type": "application/json" },
    ...(body === undefined ? undefined : { body: JSON.stringify(body) }),
  });

const json = <S extends Schema.Top>(schema: S, response: Response) =>
  Effect.promise(() => response.text()).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(schema))),
  );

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

const seedAlice = Effect.gen(function* () {
  const handler = yield* serve;

  const statuses = [
    yield* send(
      handler,
      request("session=alice", "PUT", "/nutrition/nutrition-goal", {
        day: "2026-10-31",
        calories: 2400,
        proteinPerKilogram: 1.8,
        referenceWeight: 83,
      }),
    ),
    yield* send(
      handler,
      request("session=alice", "POST", "/nutrition/food-entries", {
        entries: WINDOW.map((day, index) => ({
          id: entryId(index + 1),
          food: FoodReference.cases.CatalogProduct.make({ barcode: Barcode.make(TWAROG) }),
          amount: 1800,
          eatenAt: `${day}T13:00:00+01:00`,
        })),
      }),
    ),
    yield* send(
      handler,
      request("session=alice", "POST", "/body/measurements", {
        weighIns: WEIGH_IN_DAYS.map((day, index) => ({
          takenAt: `${day}T07:00:00.000Z`,
          weightKg: 83 - index * 0.1,
          source: "apple-health",
        })),
      }),
    ),
  ];

  for (const day of FULL_DAYS) {
    statuses.push(
      yield* send(handler, request("session=alice", "PUT", `/nutrition/food-days/${day}/closure`)),
    );
  }

  return statuses.map((response) => response.status);
});

describe("Energy Balance on Postgres", () => {
  layer(layerCatalog)((it) => {
    it.effect("estimates the Energy Expenditure from Full Days and the Weight Trend", () =>
      Effect.gen(function* () {
        const statuses = yield* seedAlice;
        const handler = yield* serve;

        const balance = yield* json(
          EnergyBalance,
          yield* send(
            handler,
            request("session=alice", "GET", "/diagnostics/energy-balance?day=2026-11-28"),
          ),
        );

        assert.isTrue(statuses.every((status) => status < 300));
        assert.deepStrictEqual(
          [balance.from, balance.to, balance.windowDays, balance.days.length],
          ["2026-11-01", "2026-11-28", 28, 28],
        );
        assert.deepStrictEqual(
          [balance.fullDays, balance.weighIns, balance.averageIntake],
          [15, 10, 2394],
        );
        assert.deepStrictEqual(
          [balance.days[0], balance.days[27]].map((day) => [
            day?.calories,
            day?.full,
            day?.goalCalories,
          ]),
          [
            [2394, true, 2400],
            [2394, false, 2400],
          ],
        );
        assert.isBelow(balance.weightTrendChangeKg ?? 0, 0);

        const estimated = EnergyExpenditure.match(balance.expenditure, {
          Estimated: (expenditure) => expenditure,
          BelowMinimumSample: () => null,
        });

        assert.isAbove(estimated?.calories ?? 0, 2394);
        assert.strictEqual((estimated?.calories ?? 1) % 10, 0);
        assert.deepStrictEqual(
          estimated?.goalProposals.map(({ pace, calories, proteinPerKilogram }) => [
            pace,
            calories % 50,
            proteinPerKilogram,
          ]),
          [
            [0, 0, 1.8],
            [-0.25, 0, 1.8],
            [-0.5, 0, 1.8],
          ],
        );
        assert.strictEqual(balance.startingGoal?.pace, null);
      }),
    );

    it.effect("tells another User over MCP how far they are from the Minimum Sample", () =>
      Effect.gen(function* () {
        const handler = yield* serve;

        const result = yield* read(
          ToolResult(EnergyBalance),
          yield* send(
            handler,
            callTool("Bearer bob-token", "body_os.get_energy_balance", { day: "2026-11-28" }),
          ),
        );

        const balance = result.result.structuredContent;

        assert.deepStrictEqual(
          [balance.fullDays, balance.weighIns, balance.averageIntake, balance.startingGoal],
          [0, 0, null, null],
        );
        assert.deepStrictEqual(
          balance.expenditure,
          EnergyExpenditure.cases.BelowMinimumSample.make({
            minimumFullDays: 14,
            minimumWeighIns: 8,
          }),
        );
      }),
    );
  });
});
