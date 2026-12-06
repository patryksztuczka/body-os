import { UserId } from "@body-os/domain/identity/user";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const NewUser = Schema.Struct({ id: UserId, email: Schema.String });

export const insertUser = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    yield* SqlSchema.void({
      Request: NewUser,
      execute: (user) => sql`
        insert into "users" ("id", "name", "email", "emailVerified")
        values (${user.id}, ${user.id}, ${user.email}, true)
      `,
    })({ id: UserId.make(id), email: `${id}@example.com` });

    return UserId.make(id);
  }).pipe(Effect.orDie);
