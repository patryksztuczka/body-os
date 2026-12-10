import { Effect } from "effect";

import { phoneDatabase } from "../../../shared/testing/phone-database.ts";
import { layerSqlite } from "../api/training-sqlite.ts";

export const layerMemory = layerSqlite(Effect.sync(phoneDatabase));
