import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { CustomerDisplay } from "./features/display/CustomerDisplay";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element not found");
}

const isCustomerDisplay = new URLSearchParams(window.location.search).get("customer") === "1";

createRoot(root).render(
  isCustomerDisplay ? (
    <CustomerDisplay />
  ) : (
    <StrictMode>
      <App />
    </StrictMode>
  ),
);
