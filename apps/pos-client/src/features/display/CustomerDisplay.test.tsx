import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CustomerDisplay } from "./CustomerDisplay";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => undefined),
  emit: vi.fn().mockResolvedValue(undefined),
}));

describe("CustomerDisplay", () => {
  it("shows the waiting state before any cart update", () => {
    render(<CustomerDisplay />);
    expect(screen.getByText("Pesanan Anda")).toBeTruthy();
    expect(screen.getByText("Belum ada item. Selamat berbelanja!")).toBeTruthy();
  });
});
