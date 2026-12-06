import type { OxlintConfig } from "vite-plus/lint";

const skill = ".agents/skills/effect-best-practices/references";

const clientStateMessage =
  "Client state lives in Effect atoms from @body-os/client-runtime (root ADR 0010), not React Query.";

const antiSlopRules = {
  "anti-slop/no-array-filter-map": "error",
  "anti-slop/no-chained-type-assertions": "error",
  "anti-slop/no-conditional-empty-object-spread": "error",
  "anti-slop/no-known-value-widening": "error",
  "anti-slop/no-module-mocking": "error",
  "anti-slop/no-object-parameters": "error",
  "anti-slop/no-reduce-accumulator-copy": "error",
  "anti-slop/no-reflect-apply": "error",
  "anti-slop/no-reflect-get": "error",
  "anti-slop/no-runtime-typeof": "error",
  "anti-slop/no-shape-in-symbol-names": "error",
  "anti-slop/no-unknown-parameters": "error",
  "anti-slop/no-unknown-returns": "error",
  "anti-slop/no-unknown-type-aliases": "error",
  "anti-slop/no-unsafe-dictionary-type": "error",
  "anti-slop/no-widen-then-assert": "error",
  "anti-slop/require-readable-spacing": "error",
  "anti-slop/require-safety-comment-for-type-assertion": "error",
  "anti-slop-effect/no-manual-effect-error-tag": "error",
  "anti-slop-effect/no-manual-tag-comparison": "error",
  "anti-slop-effect/no-manual-tagged-construction": "error",
  "anti-slop-effect/no-service-constructor-imports": "error",
  "anti-slop-effect/prefer-effect-match": "error",
} satisfies OxlintConfig["rules"];

const effectRules = {
  "@body-os/effect/branded-ids": "error",
  "@body-os/effect/config-in-env-schema": "error",
  "@body-os/effect/effect-fn-name": "error",
  "@body-os/effect/layer-config-only-in-roots": [
    "error",
    {
      allow: [
        "apps/api/src/app.layer.ts",
        "apps/infra/src/worker.ts",
        "apps/cli/src/main.ts",
        "apps/cli/src/commands/*.ts",
      ],
    },
  ],
  "@body-os/effect/layer-naming": "error",
  "@body-os/effect/log-literal-message": "error",
  "@body-os/effect/module-boundaries": [
    "error",
    {
      sourceRoot: "packages/core/src",
      indexOnly: ["packages/*/src/**"],
      rootFiles: ["apps/*/src/*"],
    },
  ],
  "@body-os/effect/no-decode-sync": "error",
  "@body-os/effect/no-domain-adapters": "error",
  "@body-os/effect/no-domain-sql": "error",
  "@body-os/effect/no-error-instanceof": "error",
  "@body-os/effect/no-error-subclass": "error",
  "@body-os/effect/no-new-promise": "error",
  "@body-os/effect/no-store-fakes": "error",
  "@body-os/effect/no-throw-in-effect": "error",
  "@body-os/effect/no-try-in-tests": "error",
  "@body-os/effect/no-untyped-failure": "error",
  "@body-os/effect/redacted-secrets": "error",
  "@body-os/effect/retry-requires-while": "error",
  "@body-os/effect/run-only-in-entry-points": [
    "error",
    {
      allow: ["apps/cli/src/main.ts", "**/vitest.global-setup.ts"],
    },
  ],
  "@body-os/effect/service-explicit-shape": "error",
  "@body-os/effect/service-id-matches-path": [
    "error",
    {
      prefix: "body-os/core",
      sourceRoot: "packages/core/src",
      extraRoots: {
        "packages/*/src": "body-os/*",
      },
      idSource: "class",
    },
  ],
  "@body-os/effect/tagged-error-naming": ["error", { filePattern: "\\.errors\\.ts$" }],
  "@body-os/effect/try-requires-catch": "error",
} satisfies OxlintConfig["rules"];

const testHygieneRules = {
  "@body-os/test-hygiene/no-polling-loop-in-tests": "error",
  "@body-os/test-hygiene/no-real-time-wait-in-tests": "error",
  "@body-os/test-hygiene/no-test-timeout-or-unreasoned-skip": "error",
  "vitest/no-disabled-tests": "off",
  "vitest/no-focused-tests": "off",
} satisfies OxlintConfig["rules"];

const lint = {
  options: { typeAware: true, denyWarnings: true, reportUnusedDisableDirectives: "error" },
  plugins: ["typescript", "oxc", "import", "promise", "vitest"],
  jsPlugins: [
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    { name: "anti-slop-effect", specifier: "./tools/oxlint/anti-slop/effect/index.ts" },
    { name: "@body-os/effect", specifier: "./tools/oxlint/body-os/effect/index.ts" },
    {
      name: "@body-os/no-comments",
      specifier: "./tools/oxlint/body-os/no-comments/index.ts",
    },
    {
      name: "@body-os/suppressions",
      specifier: "./tools/oxlint/body-os/suppressions/index.ts",
    },
    {
      name: "@body-os/test-hygiene",
      specifier: "./tools/oxlint/body-os/test-hygiene/index.ts",
    },
    { name: "@body-os/frontend", specifier: "./tools/oxlint/body-os/frontend/index.ts" },
  ],
  categories: { correctness: "error" },
  env: { builtin: true, es2024: true },
  rules: {
    ...antiSlopRules,
    "@body-os/no-comments/no-comments": "error",
    "@body-os/suppressions/require-suppression-reason": "error",
    "no-alert": "error",
    "no-debugger": "error",
    "no-unused-vars": "off",
    "typescript/no-unused-vars": "error",
    "import/no-cycle": "error",
    "oxc/no-accumulating-spread": "error",
    "vitest/no-restricted-vi-methods": [
      "error",
      {
        useFakeTimers: `Use TestClock (see ${skill}/01-default-services.md).`,
        setSystemTime: `Use TestClock (see ${skill}/01-default-services.md).`,
      },
    ],
  },
  overrides: [
    {
      files: ["**/*.test.ts", "**/*.test.tsx"],
      rules: testHygieneRules,
    },
    {
      files: ["apps/web/**", "apps/mobile/**", "packages/ui/**"],
      plugins: ["react"],
      env: { browser: true },
    },
    {
      files: ["apps/web/src/**"],
      rules: {
        "@body-os/frontend/feature-boundaries": [
          "error",
          {
            featuresRoot: "apps/web/src/features",
            layers: ["apps/web/src/shared", "apps/web/src/features", "apps/web/src/app"],
            roots: ["apps/web/src/runtime.ts"],
          },
        ],
      },
    },
    {
      files: ["apps/mobile/src/**"],
      rules: {
        "@body-os/frontend/feature-boundaries": [
          "error",
          {
            featuresRoot: "apps/mobile/src/features",
            layers: ["apps/mobile/src/shared", "apps/mobile/src/features", "apps/mobile/src/app"],
            roots: ["apps/mobile/src/runtime.ts"],
          },
        ],
        "@body-os/frontend/accessible-controls": "error",
      },
    },
    {
      files: [
        "apps/mobile/src/**",
        "packages/client-runtime/src/**",
        "packages/domain/src/**",
        "packages/ui/src/**",
      ],
      rules: {
        "@body-os/frontend/hermes-builtins": "error",
      },
    },
    {
      files: ["apps/**", "packages/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [{ name: "@tanstack/react-query", message: clientStateMessage }],
            patterns: [{ group: ["@tanstack/react-query/*"], message: clientStateMessage }],
          },
        ],
      },
    },
    {
      files: ["apps/api/**", "apps/cli/**", "apps/infra/**", "packages/**"],
      rules: effectRules,
    },
    {
      files: [
        "apps/api/**",
        "apps/cli/**",
        "apps/infra/**",
        "packages/auth/**",
        "packages/database/**",
        "packages/mail/**",
        "scripts/**",
        "tools/**",
        "*.config.ts",
      ],
      env: { node: true },
    },
    {
      files: ["tools/oxlint/**"],
      rules: { "anti-slop/no-runtime-typeof": "off" },
    },
  ],
  ignorePatterns: [
    "**/dist/**",
    "**/node_modules/**",
    "**/coverage/**",
    "tools/oxlint/anti-slop/**",
    "apps/web/src/paraglide/**",
    "apps/mobile/src/paraglide/**",
    "apps/mobile/uniwind-types.d.ts",
    ".agents/**",
    ".claude/**",
    ".scratch/**",
  ],
} satisfies OxlintConfig;

export default lint;
