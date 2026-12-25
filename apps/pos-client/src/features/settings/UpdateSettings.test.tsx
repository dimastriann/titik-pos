import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsScreen } from "./SettingsScreen";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);
const mockCheck = vi.mocked(check);
const mockRelaunch = vi.mocked(relaunch);

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue(null);
  mockCheck.mockReset();
  mockRelaunch.mockClear();
});

function renderSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SettingsScreen deviceUuid="device-1234" onForgetDevice={vi.fn()} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Tentang" }));
}

describe("update settings", () => {
  it("reports when the app is up to date", async () => {
    mockCheck.mockResolvedValue(null);
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Cek pembaruan" }));

    expect(await screen.findByText("Aplikasi sudah versi terbaru.")).toBeTruthy();
  });

  it("backs up before installing an available update and relaunches", async () => {
    const calls: string[] = [];
    mockInvoke.mockImplementation((command: string) => {
      if (command === "backup_before_update") {
        calls.push("backup");
        return Promise.resolve("C:\\backups\\titikpos-auto.db");
      }
      return Promise.resolve(null);
    });
    const downloadAndInstall = vi.fn(async (onEvent?: (event: unknown) => void) => {
      calls.push("install");
      onEvent?.({ event: "Started", data: { contentLength: 100 } });
      onEvent?.({ event: "Progress", data: { chunkLength: 50 } });
      onEvent?.({ event: "Finished" });
    });
    mockCheck.mockResolvedValue({
      version: "0.2.0",
      body: "Perbaikan penting",
      downloadAndInstall,
    } as unknown as Update);
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Cek pembaruan" }));
    expect(await screen.findByText("Versi 0.2.0 tersedia.")).toBeTruthy();
    expect(screen.getByText("Perbaikan penting")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Pasang pembaruan" }));

    await waitFor(() => {
      expect(downloadAndInstall).toHaveBeenCalledTimes(1);
      expect(mockRelaunch).toHaveBeenCalledTimes(1);
    });
    expect(calls).toEqual(["backup", "install"]);
  });

  it("does not install when the pre-update backup fails", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "backup_before_update") {
        return Promise.reject({ code: "BACKUP", message: "Disk penuh." });
      }
      return Promise.resolve(null);
    });
    const downloadAndInstall = vi.fn();
    mockCheck.mockResolvedValue({
      version: "0.2.0",
      body: "Perbaikan penting",
      downloadAndInstall,
    } as unknown as Update);
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: "Cek pembaruan" }));
    expect(await screen.findByText("Versi 0.2.0 tersedia.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pasang pembaruan" }));

    expect(await screen.findByText("Disk penuh.")).toBeTruthy();
    expect(downloadAndInstall).not.toHaveBeenCalled();
    expect(mockRelaunch).not.toHaveBeenCalled();
  });
});
