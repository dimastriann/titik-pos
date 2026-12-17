import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const e2eRoot = path.join(os.tmpdir(), "titikpos-e2e");
const tempRoot = path.join(e2eRoot, `${process.pid}-${Date.now()}`);
mkdirSync(tempRoot, { recursive: true });

process.env.TITIKPOS_DATA_DIR = path.join(tempRoot, "data");
process.env.TITIKPOS_KEYRING_SERVICE = `id.titikpos.pos.e2e.${process.pid}`;
process.env.WEBVIEW2_USER_DATA_FOLDER = path.join(tempRoot, "webview2");

const appRoot = path.resolve(import.meta.dirname, "..");
const appBinaryPath = path.resolve(appRoot, "src-tauri/target/debug/pos-client.exe");
const devUrl = "http://localhost:1420/";
let devServer;

function stopDevServer() {
  if (!devServer?.pid) {
    return;
  }
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(devServer.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    devServer.kill();
  }
  devServer = undefined;
}

async function waitForDevServer(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(devUrl);
      if (response.ok) {
        return;
      }
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Vite dev server did not start at ${devUrl}`);
}

export const config = {
  runner: "local",
  specs: [path.join(import.meta.dirname, "specs", "**", "*.e2e.js")],
  maxInstances: 1,
  capabilities: [
    {
      browserName: "tauri",
      "tauri:options": {
        application: appBinaryPath,
      },
    },
  ],
  services: [
    [
      "@wdio/tauri-service",
      {
        appBinaryPath,
        driverProvider: "embedded",
        embeddedPort: 4445,
        startTimeout: 60000,
        commandTimeout: 30000,
      },
    ],
  ],
  logLevel: process.env.E2E_LOG_LEVEL ?? "warn",
  waitforTimeout: 15000,
  connectionRetryTimeout: 120000,
  connectionRetryCount: 2,
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 120000,
  },
  onPrepare: async () => {
    devServer = spawn(process.execPath, [path.join(appRoot, "node_modules/vite/bin/vite.js")], {
      cwd: appRoot,
      stdio: "ignore",
      env: {
        ...process.env,
        VITE_WDIO_E2E: "true",
      },
    });
    await waitForDevServer();
  },
  onComplete: () => {
    stopDevServer();
    try {
      rmSync(e2eRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // WebView2 can keep its profile files locked briefly after the app exits.
    }
  },
};
