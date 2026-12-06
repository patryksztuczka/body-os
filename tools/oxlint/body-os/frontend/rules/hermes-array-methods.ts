import { defineRule } from "vite-plus/lint/plugins";

const missingInHermes: ReadonlyMap<string, string> = new Map([
  ["toSorted", "`[...items].sort(…)` or `Array.sort(order)` from effect"],
  ["toReversed", "`[...items].reverse()` or `Array.reverse` from effect"],
  ["toSpliced", "`Array.remove` or `Array.insertAt` from effect"],
]);

export const hermesArrayMethodsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Refuse the ES2023 copying array methods that Hermes does not have, so the mobile app does not crash where jsdom tests pass.",
    },
    messages: {
      missing:
        "`.{{method}}()` is undefined in Hermes, the engine the iPhone app runs on, so the screen fails with `undefined is not a function` while the jsdom tests pass. Use {{instead}}.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;

        if (callee.type !== "MemberExpression" || callee.computed) return;

        if (callee.property.type !== "Identifier") return;

        const instead = missingInHermes.get(callee.property.name);

        if (instead === undefined) return;

        context.report({
          node: callee.property,
          messageId: "missing",
          data: { method: callee.property.name, instead },
        });
      },
    };
  },
});
