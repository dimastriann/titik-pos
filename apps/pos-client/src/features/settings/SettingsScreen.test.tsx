import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    if (command === "get_api_base_url") {
      return Promise.resolve("http://127.0.0.1:8069");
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

  it("saves the API server URL", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "get_api_base_url") {
        return Promise.resolve("http://127.0.0.1:8069");
      }
      if (command === "set_api_base_url") {
        return Promise.resolve("https://pos.example.test");
      }
      if (command === "get_odoo_database") {
        return Promise.resolve("");
      }
      if (command === "set_odoo_database") {
        return Promise.resolve("pos_staging");
      }
      return Promise.resolve(null);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <SettingsScreen deviceUuid="device-1234" onForgetDevice={vi.fn()} />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sinkronisasi" }));
    const input = await screen.findByLabelText("Server API");
    fireEvent.change(input, { target: { value: "https://pos.example.test" } });
    fireEvent.change(screen.getByLabelText("Nama database (opsional)"), {
      target: { value: "pos_staging" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan server" }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("set_api_base_url", {
        url: "https://pos.example.test",
      });
      expect(mockInvoke).toHaveBeenCalledWith("set_odoo_database", {
        database: "pos_staging",
      });
    });
  });
});
