import { Effect, Schema, Semaphore } from "effect";

type SqlValue = string | number | null;

type SqlRow = Readonly<Record<string, string | number | bigint | null | ArrayBufferView>>;

export interface SqliteDatabase {
  readonly execAsync: (source: string) => Promise<void>;
  readonly runAsync: (source: string, params: Array<SqlValue>) => Promise<object>;
  readonly getAllAsync: (source: string, params: Array<SqlValue>) => Promise<Array<SqlRow>>;
  readonly closeAsync: () => Promise<void>;
}

const VersionRow = Schema.Struct({ user_version: Schema.Int });

export const openSqlite = <E>(
  open: Effect.Effect<SqliteDatabase, E>,
  failed: (operation: string) => (cause: unknown) => E,
) =>
  Effect.gen(function* () {
    const db = yield* Effect.acquireRelease(open, (opened) =>
      Effect.ignore(Effect.tryPromise({ try: () => opened.closeAsync(), catch: () => undefined })),
    );

    const lock = yield* Semaphore.make(1);

    const exec = (operation: string, source: string) =>
      Effect.tryPromise({ try: () => db.execAsync(source), catch: failed(operation) });

    const run = (operation: string, source: string, params: Array<SqlValue> = []) =>
      Effect.asVoid(
        Effect.tryPromise({ try: () => db.runAsync(source, params), catch: failed(operation) }),
      );

    const rows = <A, I>(
      operation: string,
      schema: Schema.Codec<A, I>,
      source: string,
      params: Array<SqlValue> = [],
    ) =>
      Effect.tryPromise({
        try: () => db.getAllAsync(source, params),
        catch: failed(operation),
      }).pipe(
        Effect.flatMap((found) =>
          Schema.decodeUnknownEffect(Schema.Array(schema))(found).pipe(
            Effect.mapError(failed(operation)),
          ),
        ),
      );

    const json = <A, I>(operation: string, schema: Schema.Codec<A, I>, value: A) =>
      Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
        Effect.mapError(failed(operation)),
      );

    const serialized = <A>(effect: Effect.Effect<A, E>) => Semaphore.withPermits(lock, 1)(effect);

    const transaction = <A>(operation: string, effect: Effect.Effect<A, E>) =>
      serialized(
        Effect.uninterruptible(
          Effect.gen(function* () {
            yield* exec(operation, "BEGIN IMMEDIATE");

            return yield* effect.pipe(
              Effect.tap(() => exec(operation, "COMMIT")),
              Effect.tapError(() => Effect.ignore(exec(operation, "ROLLBACK"))),
            );
          }),
        ),
      );

    const migrate = (
      operation: string,
      version: number,
      upgrade: (from: number) => Effect.Effect<void, E>,
    ) =>
      Effect.gen(function* () {
        const [found] = yield* rows(operation, VersionRow, "PRAGMA user_version");
        const from = found?.user_version ?? 0;

        if (from >= version) return;

        yield* transaction(
          operation,
          Effect.andThen(upgrade(from), exec(operation, `PRAGMA user_version = ${version}`)),
        );
      });

    return { exec, run, rows, json, serialized, transaction, migrate };
  });
