/// <reference types="node" />
import { DatabaseSync } from "node:sqlite";

import type { SqliteDatabase } from "../api/food-journal-sqlite.ts";

export const phoneDatabase = (): SqliteDatabase => {
  const db = new DatabaseSync(":memory:");

  return {
    execAsync: async (source) => {
      db.exec(source);
    },
    runAsync: async (source, params) => db.prepare(source).run(...params),
    getAllAsync: async (source, params) => db.prepare(source).all(...params),
    closeAsync: async () => {
      db.close();
    },
  };
};
