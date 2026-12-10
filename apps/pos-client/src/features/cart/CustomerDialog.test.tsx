import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Customer } from "../../lib/api";
import { CustomerDialog } from "./CustomerDialog";

const customers: Customer[] = [
  { id: 1, name: "Sari Melati", phone: "0812", email: "", active: true, updated_at: "" },
  { id: 2, name: "Budi Santoso", phone: "0813", email: "", active: true, updated_at: "" },
];

describe("CustomerDialog", () => {
  it("filters customers and applies the selected one", () => {
    const onSelect = vi.fn();
    render(
      <CustomerDialog
        customers={customers}
        selectedId={null}
        onSelect={onSelect}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Cari nama atau nomor HP"), {
      target: { value: "Budi" },
    });
    expect(screen.queryByText("Sari Melati")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Budi Santoso/ }));
    fireEvent.click(screen.getByRole("button", { name: "Gunakan Pelanggan" }));
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it("can clear the selected customer", () => {
    const onSelect = vi.fn();
    render(
      <CustomerDialog customers={customers} selectedId={1} onSelect={onSelect} onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pelanggan Umum" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("creates and selects a new customer", async () => {
    const created = {
      id: 9,
      name: "Dewi Lestari",
      phone: "0819",
      email: "dewi@example.test",
      active: true,
      updated_at: "",
    };
    const onCreate = vi.fn().mockResolvedValue(created);
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <CustomerDialog
        customers={customers}
        selectedId={null}
        onSelect={onSelect}
        onClose={onClose}
        onCreate={onCreate}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Member Baru/ }));
    fireEvent.change(screen.getByLabelText("Nama pelanggan"), {
      target: { value: "Dewi Lestari" },
    });
    fireEvent.change(screen.getByLabelText("Nomor HP"), { target: { value: "0819" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan pelanggan" }));

    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledWith({
        name: "Dewi Lestari",
        phone: "0819",
        email: "",
      }),
    );
    expect(onSelect).toHaveBeenCalledWith(9);
    expect(onClose).toHaveBeenCalled();
  });
});
