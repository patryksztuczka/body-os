import { createStaticNavigation, useNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Pressable, Text } from "react-native";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderOnPhone } from "../../../test/render.tsx";
import { AccountScreen, AccountSheet } from "./account-screen.tsx";

const signedIn = { name: "Patryk", email: "demo@example.com" };

describe("AccountSheet", () => {
  it("shows who is signed in", () => {
    render(<AccountSheet user={signedIn} onClose={() => undefined} onSignOut={() => undefined} />);

    expect(screen.getByRole("heading", { name: "Konto" })).toBeTruthy();
    expect(screen.getByTestId("account-name").textContent).toBe("Patryk");
    expect(screen.getByTestId("account-email").textContent).toBe("demo@example.com");
  });

  it("closes from the sheet header", () => {
    const onClose = vi.fn<() => void>();

    render(<AccountSheet user={signedIn} onClose={onClose} onSignOut={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("signs out from a full-width button", () => {
    const onSignOut = vi.fn<() => void>();

    render(<AccountSheet user={signedIn} onClose={() => undefined} onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole("button", { name: "Wyloguj się" }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });
});

describe("AccountScreen", () => {
  it("closes the sheet back to the screen it opened from", async () => {
    const Home = () => {
      const navigation = useNavigation();

      return (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate("Account")}
          testID="home"
        >
          <Text>home</Text>
        </Pressable>
      );
    };

    const App = createStaticNavigation(
      createNativeStackNavigator({
        screenOptions: { headerShown: false },
        screens: { Home, Account: { screen: AccountScreen, options: { presentation: "modal" } } },
      }),
    );

    renderOnPhone(<App />);

    await act(async () => fireEvent.click(await screen.findByTestId("home")));
    await act(async () => fireEvent.click(await screen.findByTestId("account-close")));

    expect(screen.queryByTestId("account-screen")).toBeNull();
    expect(screen.getByTestId("home")).toBeTruthy();
  });
});
