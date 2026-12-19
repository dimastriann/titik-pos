import { check, fail, sleep } from "k6";
import { randomBytes } from "k6/crypto";
import http from "k6/http";

const BASE_URL = (__ENV.BASE_URL || "http://127.0.0.1:8069").replace(/\/+$/, "");
const SCENARIO = __ENV.SCENARIO || "health";
const TOKEN = __ENV.DEVICE_TOKEN || "";
const TOKENS = (__ENV.DEVICE_TOKENS || TOKEN)
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const VUS = Number(__ENV.VUS || 5);
const DURATION = __ENV.DURATION || "20s";
const ORDER_VUS = Number(__ENV.ORDER_VUS || 1);
const ORDER_DURATION = __ENV.ORDER_DURATION || "10s";
const ORDER_QTY = Number(__ENV.ORDER_QTY || 1);
const ORDER_PAUSE = Number(__ENV.ORDER_PAUSE || 1);
const PRODUCT_ID = Number(__ENV.PRODUCT_ID || 0);
const PAYMENT_METHOD_ID = Number(__ENV.PAYMENT_METHOD_ID || 0);

const scenarios = {
  health: {
    executor: "constant-vus",
    exec: "health",
    vus: VUS,
    duration: DURATION,
  },
  catalog: {
    executor: "constant-vus",
    exec: "catalog",
    vus: VUS,
    duration: DURATION,
  },
  orders: {
    executor: "constant-vus",
    exec: "orders",
    vus: ORDER_VUS,
    duration: ORDER_DURATION,
    gracefulStop: "5s",
  },
};

export const options = {
  scenarios: { [SCENARIO]: scenarios[SCENARIO] },
  thresholds: {
    checks: ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<800"],
  },
};

function vuToken() {
  return TOKENS[(__VU - 1) % Math.max(TOKENS.length, 1)] || TOKEN;
}

function headers(token = vuToken()) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

function uuidv4() {
  const bytes = new Uint8Array(randomBytes(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export function setup() {
  if (SCENARIO === "health") {
    return {};
  }
  if (!TOKENS.length) {
    fail("DEVICE_TOKEN or DEVICE_TOKENS is required for catalog/order scenarios.");
  }
  if (SCENARIO === "catalog") {
    return {};
  }

  const connections = TOKENS.map((token) => {
    const authHeaders = headers(token);
    const configResponse = http.get(`${BASE_URL}/api/v1/config`, { headers: authHeaders });
    if (configResponse.status !== 200) {
      fail(`GET /api/v1/config failed: ${configResponse.status} ${configResponse.body}`);
    }
    const config = configResponse.json();
    const paymentMethod =
      config.payment_methods.find((method) => method.id === PAYMENT_METHOD_ID) ||
      config.payment_methods.find((method) => method.type === "cash") ||
      config.payment_methods[0];
    if (!paymentMethod) {
      fail("No payment method is configured for this POS config.");
    }

    const shiftResponse = http.get(`${BASE_URL}/api/v1/sync/shifts/status`, {
      headers: authHeaders,
    });
    if (shiftResponse.status !== 200) {
      fail(`GET /api/v1/sync/shifts/status failed: ${shiftResponse.status}`);
    }
    if (shiftResponse.json().status !== "open") {
      fail("Open a shift on the test device before running catalog/order tests.");
    }

    const catalogResponse = http.get(`${BASE_URL}/api/v1/catalog/products?limit=500`, {
      headers: authHeaders,
    });
    if (catalogResponse.status !== 200) {
      fail(`GET /api/v1/catalog/products failed: ${catalogResponse.status}`);
    }
    const items = catalogResponse.json().items;
    const product =
      items.find((item) => item.id === PRODUCT_ID) ||
      items.find((item) => item.price > 0 && item.tax_ids.length === 0);
    if (!product) {
      fail("Set PRODUCT_ID to a tax-free product before running the order test.");
    }
    return { headers: authHeaders, product, paymentMethodId: paymentMethod.id };
  });

  return { connections };
}

export function health() {
  const response = http.get(`${BASE_URL}/api/v1/health`);
  check(response, {
    "health 200": (res) => res.status === 200,
    "health ok": (res) => res.json("status") === "ok",
  });
  sleep(1);
}

export function catalog() {
  const response = http.get(`${BASE_URL}/api/v1/catalog/products?limit=100`, {
    headers: headers(),
  });
  check(response, {
    "catalog 200": (res) => res.status === 200,
    "catalog has items": (res) => Array.isArray(res.json("items")),
  });
  sleep(1);
}

export function orders(data) {
  const connections = data.connections || [data];
  const connection = connections[(__VU - 1) % connections.length];
  const product = connection.product;
  const amount = product.price * ORDER_QTY;
  const payload = {
    orders: [
      {
        id: uuidv4(),
        lines: [
          {
            product_id: product.id,
            qty: ORDER_QTY,
            unit_price: product.price,
            tax_ids: [],
          },
        ],
        payments: [
          {
            payment_method_id: connection.paymentMethodId,
            amount,
            method: "cash",
          },
        ],
        totals: { total: amount, tax: 0 },
        note: "k6 load test",
      },
    ],
  };
  const response = http.post(`${BASE_URL}/api/v1/sync/orders`, JSON.stringify(payload), {
    headers: connection.headers,
  });
  check(response, {
    "order sync 200": (res) => res.status === 200,
    "order accepted": (res) => res.json("results")?.[0]?.status === "accepted",
  });
  sleep(ORDER_PAUSE);
}
