import { isRouteErrorResponse, useRouteError } from "react-router";

import { AppErrorPage } from "./app-error-page.tsx";

export const NotFoundPage = () => <AppErrorPage notFound />;

export const RouteError = () => {
  const error = useRouteError();

  return <AppErrorPage notFound={isRouteErrorResponse(error) && error.status === 404} />;
};
