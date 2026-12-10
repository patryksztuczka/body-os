import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";

export type LastLoaded<A> = { readonly value: A | undefined; readonly stale: boolean };

export const useLastLoaded = <A extends object, E>(
  result: AsyncResult.AsyncResult<A, E>,
): LastLoaded<A> => {
  const current = Option.getOrUndefined(AsyncResult.value(result));
  const [last, setLast] = useState(current);

  if (current !== undefined && current !== last) setLast(current);

  return { value: current ?? last, stale: current === undefined && last !== undefined };
};
