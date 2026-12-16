import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { CustomerDisplay } from "./features/display/CustomerDisplay";
import "./styles.css";

async function start() {
  if (import.meta.env.VITE_WDIO_E2E === "true") {
    await import("@wdio/tauri-plugin");
  }

  const root = document.getElementById("root");
  if (!root) {
    throw new Error("Root element not found");
  }

  const isCustomerDisplay = new URLSearchParams(window.location.search).get("customer") === "1";

  const displayClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });

  createRoot(root).render(
    isCustomerDisplay ? (
      <QueryClientProvider client={displayClient}>
        <CustomerDisplay />
      </QueryClientProvider>
    ) : (
      <StrictMode>
        <App />
      </StrictMode>
    ),
  );
}

void start();
