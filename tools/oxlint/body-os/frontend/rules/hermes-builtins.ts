import { defineRule } from "vite-plus/lint/plugins";

const missingOnHermes: ReadonlySet<string> = new Set(["toSorted", "toReversed", "toSpliced"]);

export const hermesBuiltinsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep code the iPhone app bundles off the ES2023 array methods Hermes does not have, which type-check and pass jsdom tests but crash the app.",
    },
    messages: {
      missing:
        "`.{{method}}()` is not in Hermes, the engine the mobile app runs on: it type-checks and passes the jsdom tests, then the screen crashes with `undefined is not a function`. Copy first instead, such as `[...items].sort(compare)`.",
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (
          !node.computed &&
          node.property.type === "Identifier" &&
          missingOnHermes.has(node.property.name)
        ) {
          context.report({
            node: node.property,
            messageId: "missing",
            data: { method: node.property.name },
          });
        }
      },
    };
  },
});
