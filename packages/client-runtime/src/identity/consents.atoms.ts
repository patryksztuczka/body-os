import { clientRuntime } from "../atom-runtime/index.ts";
import { Consents } from "./consents.ts";

export const consents = clientRuntime.atom(Consents.use((client) => client.list));
