import { Atom } from "effect/reactivity";

import { unavailableFoodScanner } from "./food-scanner.ts";
import type { FoodScanner } from "./food-scanner.ts";

export const foodScanner = Atom.make<FoodScanner>(unavailableFoodScanner).pipe(Atom.keepAlive);

export const scannerAccess = Atom.make((get) => get(foodScanner).access);
