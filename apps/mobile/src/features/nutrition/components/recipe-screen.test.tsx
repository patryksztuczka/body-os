import { foodDay } from "@body-os/client-runtime/nutrition";
import { FoodReference, RecipeId } from "@body-os/domain/nutrition/food-reference";
import { Ingredient, recipeOf } from "@body-os/domain/nutrition/recipe";
import { useAtomValue } from "@effect/atom-react";
import { createStaticNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { DateTime } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Pressable, Text } from "react-native";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { eatenAtOn } from "../clock.ts";
import { mealOf } from "../food-day-view.ts";
import { useFoodFlows } from "../food-flows.ts";
import {
  dayAgo,
  entryOf,
  foodInMemory,
  NEW_RECIPE_ID,
  productOf,
  startingGoal,
} from "../testing/food-in-memory.ts";
import type { FoodCalls, FoodShelf } from "../testing/food-in-memory.ts";
import { AddFoodStack } from "./add-food-stack.tsx";
import { NutritionFlows } from "./nutrition-flows.tsx";

const yesterday = dayAgo(1);

const chicken = productOf({
  barcode: "5900820000301",
  name: "Pierś z kurczaka",
  brand: "Drobex",
  kcalPer100: 100,
  proteinPer100: 22,
  servings: [],
});

const rice = productOf({
  barcode: "5900820000318",
  name: "Ryż basmati",
  brand: "Sonko",
  kcalPer100: 350,
  proteinPer100: 7,
  servings: [{ name: "Torebka", amount: 100 }],
});

const ingredientOf = (product: typeof chicken, amount: number) =>
  new Ingredient({
    food: FoodReference.cases.CatalogProduct.make({ barcode: product.barcode }),
    name: product.name,
    brand: product.brand,
    amount,
    serving: null,
    nutritionBasis: product.nutritionBasis,
    nutritionValues: product.nutritionValues,
  });

const chickenWithRice = recipeOf({
  id: RecipeId.make("2b3c4d5e-6f70-4a1b-9c2d-3e4f5a6b7c8d"),
  name: chicken.name,
  ingredients: [ingredientOf(chicken, 400), ingredientOf(rice, 200)],
  cookedWeight: 1000,
  servingCount: 4,
});

const Start = () => {
  const flows = useFoodFlows();
  const shown = useAtomValue(foodDay(yesterday));

  const lunch = AsyncResult.isSuccess(shown) ? (mealOf(shown.value, "lunch")?.entries ?? []) : [];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => flows.addFood({ day: yesterday, meal: "dinner" })}
        testID="start"
      >
        <Text>start</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => flows.saveMealAsRecipe({ day: yesterday, meal: "lunch" }, lunch)}
        testID="save-lunch"
      >
        <Text>save lunch</Text>
      </Pressable>
    </>
  );
};

const App = createStaticNavigation(
  createNativeStackNavigator({
    layout: ({ children }) => <NutritionFlows>{children}</NutritionFlows>,
    screenOptions: { headerShown: false },
    screens: { Start, FoodAdd: AddFoodStack },
  }),
);

const onTop = (testID: string) => {
  const found = screen.getAllByTestId(testID).at(-1);

  if (found === undefined) throw new Error(`no ${testID}`);

  return found;
};

const tap = async (testID: string) => {
  await act(async () => {
    fireEvent.click(onTop(testID));
  });
};

const type = async (testID: string, value: string) => {
  await act(async () => {
    fireEvent.change(onTop(testID), { target: { value } });
  });
};

const text = (testID: string) => onTop(testID).textContent;

const render = (
  calls: FoodCalls,
  shelf: FoodShelf,
  entries: ReadonlyArray<ReturnType<typeof entryOf>> = [],
) =>
  renderSignedIn(
    <App />,
    clientsWith(
      noCheckIns,
      noDiagnostics,
      undefined,
      foodInMemory(entries, startingGoal(2200), calls, [], shelf),
    ),
  );

const openRecipes = async (calls: FoodCalls, shelf: FoodShelf) => {
  render(calls, shelf);
  await tap("start");
  await screen.findByTestId("food-add-meal");
  await tap("food-add-tab-recipes");
};

const dinnerAt = (hours: number, minutes: number) =>
  DateTime.formatIsoOffset(eatenAtOn(yesterday, { hours, minutes }));

describe("Recipes in the add-food sheet", () => {
  it("lists a Recipe by its Servings and adds one Serving with +", async () => {
    const calls: FoodCalls = [];
    await openRecipes(calls, { recents: [], catalog: [], recipes: [chickenWithRice] });

    const row = `food-add-recipes-recipe-${chickenWithRice.id}`;
    await screen.findByTestId(row);
    expect(screen.getByTestId(row).textContent).toContain("4 porcje po 250 g · 26 g białka");
    expect(screen.getByTestId(row).textContent).toContain("275");

    await tap(`${row}-add`);

    await waitFor(() =>
      expect(calls).toStrictEqual([`log dinner ${dinnerAt(19, 0)} 250 Porcjax1`]),
    );
  });

  it("offers a new Recipe when there is none yet", async () => {
    await openRecipes([], { recents: [], catalog: [] });

    expect(await screen.findByTestId("food-add-recipes-empty")).toBeTruthy();
    await tap("food-add-recipes-new");

    expect(await screen.findByTestId("food-recipe-screen")).toBeTruthy();
    expect(text("food-recipe-title")).toBe("Nowy przepis");
  });

  it("builds a Recipe from search and saves it with its weight and Servings", async () => {
    const calls: FoodCalls = [];
    await openRecipes(calls, { recents: [], catalog: [chicken, rice] });

    await screen.findByTestId("food-add-recipes-empty");
    await tap("food-add-recipes-new");
    await screen.findByTestId("food-recipe-screen");
    await type("food-recipe-name", "Kurczak z ryżem");

    await tap("food-recipe-add-ingredient");
    expect(await screen.findByTestId("food-add-ingredient")).toBeTruthy();
    expect(screen.getAllByTestId("food-add-meal")).toHaveLength(1);
    expect(screen.getAllByTestId("food-add-yesterday")).toHaveLength(1);
    await type("food-add-search", "kurcz");
    await screen.findAllByTestId(`food-search-catalog-catalog-${chicken.barcode}`);
    await tap(`food-search-catalog-catalog-${chicken.barcode}`);
    await screen.findByTestId("food-serving-screen");
    expect(text("food-serving-add")).toBe("Dodaj do przepisu");
    await tap("food-serving-unit-basis");
    await type("food-serving-quantity", "400");
    await tap("food-serving-add");

    await screen.findByTestId("food-recipe-ingredient-0");
    expect(text("food-recipe-ingredient-0")).toContain("Pierś z kurczaka · 400 g");
    expect(text("food-recipe-total")).toBe("razem 400 kcal");

    await tap("food-recipe-add-ingredient");
    await waitFor(() => expect(screen.getAllByTestId("food-add-ingredient")).toHaveLength(1));
    await type("food-add-search", "ryż");
    await screen.findAllByTestId(`food-search-catalog-catalog-${rice.barcode}`);
    await tap(`food-search-catalog-catalog-${rice.barcode}-add`);

    await screen.findByTestId("food-recipe-ingredient-1");
    expect(text("food-recipe-total")).toBe("razem 750 kcal");

    await type("food-recipe-cooked-weight", "1000");
    await type("food-recipe-serving-count", "4");
    expect(text("food-recipe-serving")).toBe(
      "Porcja 250 g · 188 kcal · 24 g białka · resztę możesz ważyć w gramach",
    );

    await tap("food-recipe-save");

    await waitFor(() =>
      expect(calls).toStrictEqual(["recipe Kurczak z ryżem 1000 4 400-,100Torebkax1"]),
    );
    expect(await screen.findByTestId(`food-add-recipes-recipe-${NEW_RECIPE_ID}`)).toBeTruthy();
    expect(text("food-add-meal")).toContain("Kolacja");
  });

  it("will not save a dish lighter than its ingredients", async () => {
    const calls: FoodCalls = [];
    await openRecipes(calls, { recents: [], catalog: [chicken] });

    await tap("food-add-recipes-new");
    await screen.findByTestId("food-recipe-screen");
    await type("food-recipe-name", "Kurczak");
    await tap("food-recipe-add-ingredient");
    await type("food-add-search", "kurcz");
    await screen.findAllByTestId(`food-search-catalog-catalog-${chicken.barcode}`);
    await tap(`food-search-catalog-catalog-${chicken.barcode}-add`);
    await screen.findByTestId("food-recipe-ingredient-0");

    await type("food-recipe-cooked-weight", "20");

    expect(text("food-recipe-too-light")).toBe("Danie z tych składników waży co najmniej 28 g.");
    expect(onTop("food-recipe-save").getAttribute("aria-disabled")).toBe("true");
  });

  it("saves a Meal as a Recipe from the Meal's entries", async () => {
    const calls: FoodCalls = [];

    const lunch = entryOf({
      id: "44444444-4444-4444-8444-444444444444",
      day: yesterday,
      meal: "lunch",
      time: "12:40",
      name: "Kefir naturalny",
      amount: 250,
      kcalPer100: 40,
      proteinPer100: 3.2,
    });

    render(calls, { recents: [], catalog: [] }, [lunch]);
    await tap("save-lunch");

    await screen.findByTestId("food-recipe-ingredient-0");
    expect(text("food-recipe-ingredient-0")).toContain("Kefir naturalny · 250 g");
    expect(screen.getByTestId("food-recipe-cooked-weight")).toHaveProperty("value", "250 g");
    await type("food-recipe-name", "Kefir na obiad");
    await tap("food-recipe-save");

    await waitFor(() =>
      expect(calls).toStrictEqual([`recipe-from-meal ${yesterday} lunch Kefir na obiad 250 1`]),
    );
    expect(await screen.findByTestId("start")).toBeTruthy();
  });
});
