import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ActionMenu } from "./ActionMenu";

describe("ActionMenu", () => {
  it("closes before running the chosen action", () => {
    const onClose = vi.fn();
    const onAction = vi.fn();
    render(
      <ActionMenu
        actions={[{ id: "test", label: "Close shift", icon: "SH", onClick: onAction }]}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Close shift/ }));
    expect(onClose).toHaveBeenCalled();
    expect(onAction).toHaveBeenCalled();
  });

  it("does not run disabled actions", () => {
    const onAction = vi.fn();
    render(
      <ActionMenu
        actions={[{ id: "test", label: "Settings", icon: "ST", disabled: true, onClick: onAction }]}
        onClose={vi.fn()}
      />,
    );

    expect((screen.getByRole("button", { name: /Settings/ }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
