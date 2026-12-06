import { clientLayer } from "@body-os/client-runtime/atom-runtime";
import type { ClientLayer } from "@body-os/client-runtime/atom-runtime";
import { RegistryProvider } from "@effect/atom-react";
import { render } from "@testing-library/react";
import type { RenderResult } from "@testing-library/react";
import { Atom } from "effect/reactivity";
import type { ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

const phone = {
  frame: { x: 0, y: 0, width: 402, height: 874 },
  insets: { top: 62, left: 0, right: 0, bottom: 34 },
};

export const renderOnPhone = (ui: ReactNode): RenderResult =>
  render(<SafeAreaProvider initialMetrics={phone}>{ui}</SafeAreaProvider>);

export const renderSignedIn = (ui: ReactNode, clients: ClientLayer): RenderResult =>
  renderOnPhone(
    <RegistryProvider initialValues={[Atom.initialValue(clientLayer, clients)]}>
      {ui}
    </RegistryProvider>,
  );
