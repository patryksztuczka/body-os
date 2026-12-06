import { Schema } from "effect";

export const ConsentId = Schema.String.pipe(Schema.brand("ConsentId"));

export type ConsentId = typeof ConsentId.Type;
