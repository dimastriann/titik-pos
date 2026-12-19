import http from "node:http";

const OPENING_BALANCE = 50_000_000;
const PRODUCT_PRICE = 1_000_000;

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  response.end(body);
}

async function readJson(request) {
  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

const config = {
  outlet: { id: 1, name: "Kopi Senja" },
  pos_config: { id: 1, name: "TitikPOS Demo", uuid: "e2e-config-uuid" },
  currency: { id: 1, name: "IDR", symbol: "Rp", decimal_places: 2 },
  payment_methods: [{ id: 1, name: "Tunai", type: "cash" }],
  tax_config: { price_include: false, display: "none" },
  user: { id: 2, name: "Rina", login: "manager" },
  permissions: {
    can_close_shift: true,
    can_refund: true,
    can_void: true,
    can_settings: true,
    can_reports: true,
    can_manage_cash: true,
    can_approve_discount: true,
  },
  coupons: [],
};

const product = {
  id: 1,
  name: "Kopi Susu",
  default_code: "KOPI-01",
  barcode: "",
  image: "",
  price: PRODUCT_PRICE,
  currency: "IDR",
  tax_ids: [],
  taxes: [],
  category_ids: [],
  category_names: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

export function createMockOdoo(port) {
  const state = {
    paired: false,
    sessionOpen: false,
    cashSales: 0,
    acceptedOrders: new Map(),
    returns: new Map(),
    requests: [],
  };

  const handle = async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    state.requests.push(`${request.method} ${url.pathname}`);

    if (request.method === "GET" && url.pathname === "/api/v1/health") {
      return sendJson(response, 200, {
        status: "ok",
        service: "pos_sync_api",
        version: "20.0.1.4.0",
      });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/auth/pair") {
      const body = await readJson(request);
      if (body.pairing_code !== "E2E-PAIR") {
        return sendJson(response, 404, {
          error: { code: "INVALID_PAIRING_CODE", message: "Invalid pairing code." },
        });
      }
      state.paired = true;
      return sendJson(response, 200, {
        device_uuid: "e2e-device-0001",
        device_token: "e2e-token",
      });
    }

    if (request.method === "GET" && url.pathname === "/api/v1/config") {
      return sendJson(response, 200, config);
    }

    if (request.method === "GET" && url.pathname === "/api/v1/catalog/products") {
      return sendJson(response, 200, {
        items: [product],
        next_cursor: "e2e-cursor",
        has_more: false,
      });
    }

    if (request.method === "GET" && url.pathname === "/api/v1/customers") {
      return sendJson(response, 200, { items: [], next_cursor: null, has_more: false });
    }

    if (request.method === "GET" && url.pathname === "/api/v1/sync/shifts/status") {
      return sendJson(response, 200, {
        status: state.sessionOpen ? "open" : "closed",
        session: state.sessionOpen
          ? {
              id: 130,
              name: "TitikPOS Demo/00130",
              state: "opened",
              config_id: 1,
              currency: "IDR",
              opening_balance: OPENING_BALANCE,
              cash_sales: state.cashSales,
              suggested_cash: OPENING_BALANCE + state.cashSales,
            }
          : null,
        closing: null,
        previous_closing_balance: OPENING_BALANCE,
      });
    }

    if (request.method === "GET" && url.pathname === "/api/v1/sync/shifts/history") {
      return sendJson(response, 200, { items: [] });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/shifts/open") {
      await readJson(request);
      state.sessionOpen = true;
      return sendJson(response, 200, { status: "opened" });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/shifts/close") {
      const body = await readJson(request);
      state.sessionOpen = false;
      state.closedWith = body;
      return sendJson(response, 200, { status: "closed" });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/shifts/cash") {
      const body = await readJson(request);
      return sendJson(response, 200, {
        status: "ok",
        type: body.type,
        amount: body.amount,
      });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/heartbeat") {
      return sendJson(response, 200, {
        status: "ok",
        lease_until: "2026-12-31 23:59:59",
      });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/orders") {
      const body = await readJson(request);
      const results = (body.orders ?? []).map((order) => {
        const duplicate = state.acceptedOrders.has(order.id);
        const result = {
          id: order.id,
          status: duplicate ? "duplicate" : "accepted",
          server_order_id: 42,
          server_name: "POS/00042",
          server_reference: "260-1-000042",
          line_ids: [501],
          state: "paid",
        };
        if (!duplicate) {
          state.acceptedOrders.set(order.id, order);
          state.cashSales += order.totals?.total ?? 0;
        }
        return result;
      });
      return sendJson(response, 200, { results });
    }

    if (request.method === "POST" && url.pathname === "/api/v1/sync/returns") {
      const body = await readJson(request);
      const results = (body.returns ?? []).map((refund) => {
        const duplicate = state.returns.has(refund.id);
        state.returns.set(refund.id, refund);
        return {
          id: refund.id,
          status: duplicate ? "duplicate" : "accepted",
          server_order_id: 43,
          server_name: "POS/REF/00043",
          server_reference: "260-1-000043",
        };
      });
      return sendJson(response, 200, { results });
    }

    return sendJson(response, 404, {
      error: { code: "NOT_FOUND", message: `No mock for ${request.method} ${url.pathname}` },
    });
  };

  let server = null;

  return {
    state,
    async start() {
      if (server) {
        return;
      }
      server = http.createServer((request, response) => {
        void handle(request, response).catch((error) => {
          sendJson(response, 500, {
            error: { code: "MOCK_ERROR", message: String(error) },
          });
        });
      });
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", resolve);
      });
    },
    async stop() {
      if (!server) {
        return;
      }
      const current = server;
      server = null;
      await new Promise((resolve) => {
        current.close(resolve);
        current.closeAllConnections?.();
      });
    },
  };
}
