import { defineRule } from "vite-plus/lint/plugins";

const allowed = "apps/mobile/src/shared/ui/sheet-modal.tsx";

export const sheetModalRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require mobile sheets to go through shared SheetModal instead of importing Modal from react-native directly.",
    },
    messages: {
      rawModal:
        "Import `SheetModal` from `shared/ui/sheet-modal.tsx` instead of `Modal` from `react-native`, so every mobile sheet slides natively and supports swipe-to-dismiss.",
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename.replaceAll("\\", "/");

    if (filename === allowed || filename.endsWith(`/${allowed}`)) return {};

    const namespaces = new Set<string>();

    return {
      ImportDeclaration(node) {
        if (node.source.value !== "react-native") return;

        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "Modal"
          ) {
            context.report({ node: specifier, messageId: "rawModal" });
          }

          if (specifier.type === "ImportNamespaceSpecifier") {
            namespaces.add(specifier.local.name);
          }
        }
      },
      JSXOpeningElement(node) {
        if (
          node.name.type === "JSXMemberExpression" &&
          node.name.object.type === "JSXIdentifier" &&
          namespaces.has(node.name.object.name) &&
          node.name.property.name === "Modal"
        ) {
          context.report({ node: node.name, messageId: "rawModal" });
        }
      },
    };
  },
});
