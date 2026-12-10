import { Connectivity } from "@body-os/client-runtime/connectivity";
import { Effect, Layer, Queue, Stream } from "effect";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { NetworkState } from "expo-network";

const isOnline = (state: NetworkState) =>
  state.isConnected !== false && state.isInternetReachable !== false;

export const NetworkConnectivityLayer = Layer.succeed(
  Connectivity,
  Connectivity.of({
    online: Stream.callback<boolean>((queue) =>
      Effect.gen(function* () {
        const subscription = addNetworkStateListener((state) => {
          Queue.offerUnsafe(queue, isOnline(state));
        });

        yield* Effect.addFinalizer(() => Effect.sync(() => subscription.remove()));

        const online = yield* Effect.tryPromise({
          try: () => getNetworkStateAsync(),
          catch: () => undefined,
        }).pipe(
          Effect.map(isOnline),
          Effect.orElseSucceed(() => true),
        );

        Queue.offerUnsafe(queue, online);
      }),
    ).pipe(Stream.changes),
  }),
);
