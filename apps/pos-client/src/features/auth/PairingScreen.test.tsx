import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PairingScreen } from "./PairingScreen";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

function renderScreen() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <PairingScreen />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockInvoke.mockReset();
});

describe("PairingScreen", () => {
  it("submits the pairing code", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "get_api_base_url") {
        return Promise.resolve("http://127.0.0.1:8069");
      }
      if (command === "pair_device") {
        return Promise.resolve({ device_uuid: "device-uuid" });
      }
      return Promise.resolve(null);
    });
    renderScreen();

    fireEvent.change(screen.getByLabelText("Kode pairing"), {
      target: { value: "TITIK123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hubungkan perangkat" }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("pair_device", {
        pairingCode: "TITIK123",
      });
    });
  });

  it("saves the server URL and optional database name", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "get_api_base_url") {
        return Promise.resolve("http://127.0.0.1:8069");
      }
      if (command === "get_odoo_database") {
        return Promise.resolve("");
      }
      if (command === "set_api_base_url") {
        return Promise.resolve("https://pos.example.test");
      }
      if (command === "set_odoo_database") {
        return Promise.resolve("titikpos_staging");
      }
      return Promise.resolve(null);
    });
    renderScreen();

    fireEvent.change(screen.getByLabelText("Server API"), {
      target: { value: "https://pos.example.test" },
    });
    fireEvent.change(screen.getByLabelText("Nama database (opsional)"), {
      target: { value: "titikpos_staging" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("set_api_base_url", {
        url: "https://pos.example.test",
      });
      expect(mockInvoke).toHaveBeenCalledWith("set_odoo_database", {
        database: "titikpos_staging",
      });
    });
  });

  it("shows the backend error", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "get_api_base_url") {
        return Promise.resolve("http://127.0.0.1:8069");
      }
      return Promise.reject({
        code: "INVALID_PAIRING_CODE",
        message: "Kode pairing tidak valid.",
      });
    });
    renderScreen();

    fireEvent.change(screen.getByLabelText("Kode pairing"), {
      target: { value: "SALAH" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hubungkan perangkat" }));

    expect(await screen.findByText(/Kode pairing tidak valid/)).toBeTruthy();
    expect(screen.getByText("INVALID_PAIRING_CODE")).toBeTruthy();
  });
});
