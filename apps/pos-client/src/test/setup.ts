import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

localStorage.setItem("titikpos.locale", "id");

afterEach(() => {
  cleanup();
});
