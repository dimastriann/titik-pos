import { fireEvent, render, screen } from "@testing-library/react";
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
    fireEvent.click(screen.getByRole("button", { name: "Tanpa pelanggan" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});
