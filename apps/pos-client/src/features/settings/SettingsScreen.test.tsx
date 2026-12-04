import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsScreen } from "./SettingsScreen";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: string) => {
    if (command === "get_printer_profile") {
      return Promise.resolve({ kind: "spool", host: "", port: 9100, drawer_kick: false });
    }
    return Promise.resolve(null);
  });
});

describe("SettingsScreen", () => {
  it("shows general settings and device sections", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SettingsScreen deviceUuid="device-1234" onForgetDevice={vi.fn()} />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Pengaturan")).toBeTruthy();
    expect(screen.getByText("device-1234")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Perangkat" }));
    expect(await screen.findByText("Profil printer")).toBeTruthy();
    expect(screen.getByText("Scanner barcode")).toBeTruthy();
    expect(screen.getByText("Bluetooth")).toBeTruthy();
  });
});
