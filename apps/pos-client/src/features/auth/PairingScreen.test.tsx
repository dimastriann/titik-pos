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
    mockInvoke.mockResolvedValue({ device_uuid: "device-uuid" });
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

  it("shows the backend error", async () => {
    mockInvoke.mockRejectedValue({
      code: "INVALID_PAIRING_CODE",
      message: "Kode pairing tidak valid.",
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
