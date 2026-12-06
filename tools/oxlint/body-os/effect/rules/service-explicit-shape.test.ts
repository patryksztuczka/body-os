import { tester } from "../../../rule-tester.ts";
import { serviceExplicitApiRule } from "./service-explicit-shape.ts";

const error = { messageId: "missingApi" };

tester.run("@body-os/effect/service-explicit-shape", serviceExplicitApiRule, {
  valid: [
    'import { Context, Effect } from "effect"; export class TodoCatalog extends Context.Service<TodoCatalog, { readonly find: (id: string) => Effect.Effect<number> }>()("body-os/todos/TodoCatalog") {}',
    'import { Context } from "effect"; export const Db = Context.Service<DbApi>("body-os/database/Db");',
    'const Context = { Service: () => () => class {} }; class X extends Context.Service<X>()("x") {}',
  ],
  invalid: [
    {
      code: 'import { Context, Effect } from "effect"; export class TodoCatalog extends Context.Service<TodoCatalog>()("body-os/todos/TodoCatalog", { make: Effect.succeed({}) }) {}',
      errors: [error],
    },
    {
      code: 'import { Context } from "effect"; class X extends Context.Service()("x") {}',
      errors: [error],
    },
  ],
});
