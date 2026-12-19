import path from "node:path";

import { config as base } from "./wdio.conf.js";

export const config = {
  ...base,
  specs: [path.join(import.meta.dirname, "screenshots", "*.e2e.js")],
};
