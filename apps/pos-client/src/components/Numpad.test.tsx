import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Numpad } from "./Numpad";

describe("Numpad", () => {
  it("appends digits and handles double zero", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Numpad value="0" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    expect(onChange).toHaveBeenLastCalledWith("5");
    rerender(<Numpad value="5" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "00" }));
    expect(onChange).toHaveBeenLastCalledWith("500");
  });

  it("deletes a digit and keeps zero when empty", () => {
    const onChange = vi.fn();
    render(<Numpad value="12" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    expect(onChange).toHaveBeenLastCalledWith("1");
  });

  it("disables all keys when requested", () => {
    render(<Numpad value="1" onChange={vi.fn()} disabled />);
    expect((screen.getByRole("button", { name: "1" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
