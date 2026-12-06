import { createBrowserRouter } from "react-router";
import type { RouteObject } from "react-router";

import {
  ConsentPage,
  redirectSignedIn,
  requireSession,
  SignInPage,
} from "../features/auth/index.ts";
import { McpGuidePage } from "../features/mcp-guide/index.ts";
import { NotFoundPage, RouteError } from "./route-error.tsx";
import { SignedInLayout } from "./signed-in-layout.tsx";

export const routes: Array<RouteObject> = [
  {
    hydrateFallbackElement: <div className="min-h-svh" />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <McpGuidePage /> },
      { path: "sign-in", loader: redirectSignedIn, element: <SignInPage /> },
      {
        middleware: [requireSession],
        element: <SignedInLayout />,
        children: [{ path: "oauth/consent", element: <ConsentPage /> }],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
