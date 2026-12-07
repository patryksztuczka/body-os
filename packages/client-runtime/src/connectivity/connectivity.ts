import { Context, type Stream } from "effect";

export interface ConnectivityApi {
  readonly online: Stream.Stream<boolean>;
}

export class Connectivity extends Context.Service<Connectivity, ConnectivityApi>()(
  "body-os/client-runtime/connectivity/Connectivity",
) {}
