import { Effect, FileSystem, Stream } from "effect";

import { OpenFoodFactsDumpUnreadableError } from "./nutrition.errors.ts";

const CHUNK_SIZE = 1024 * 1024;

export const openFoodFactsDumpLines = (
  path: string,
): Stream.Stream<string, OpenFoodFactsDumpUnreadableError, FileSystem.FileSystem> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const unreadable = (cause: unknown) => new OpenFoodFactsDumpUnreadableError({ path, cause });
      const bytes = fs.stream(path, { chunkSize: CHUNK_SIZE }).pipe(Stream.mapError(unreadable));

      if (!path.endsWith(".gz")) {
        return bytes.pipe(Stream.decodeText(), Stream.splitLines);
      }

      const compressed = yield* Stream.toReadableStreamEffect(
        bytes.pipe(Stream.map((chunk) => new Uint8Array(chunk))),
      );

      return Stream.fromReadableStream({
        evaluate: () => compressed.pipeThrough(new DecompressionStream("gzip")),
        onError: unreadable,
      }).pipe(Stream.decodeText(), Stream.splitLines);
    }),
  );
