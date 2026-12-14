# Load tests

k6 harness for the canonical `/api/v1` endpoints.

## Scenarios

| Scenario | Access | Behavior |
|---|---|---|
| `health` | public | Repeated `GET /api/v1/health` (default, read-only) |
| `catalog` | device token | Repeated `GET /api/v1/catalog/products` |
| `orders` | device token | Pushes unique orders through `POST /api/v1/sync/orders` |

`orders` writes real `pos.order` records. Use a staging database and a dedicated
test device, never production.

## Prerequisites

- k6 installed (`k6 version`).
- Odoo running and reachable.
- For `catalog`/`orders`: a paired test device with an open shift.
- For `orders`: a tax-free product (`PRODUCT_ID`) so the test total needs no tax
  calculation. If `PRODUCT_ID` is omitted, the script picks the first product
  with an empty `tax_ids` list.

## Run

Read-only smoke test:

```powershell
$env:VUS = "5"
$env:DURATION = "20s"
k6 run loadtest/pos-api.js
```

Authenticated catalog test:

```powershell
$env:SCENARIO = "catalog"
$env:DEVICE_TOKEN = "<test-device-token>"
$env:VUS = "5"
$env:DURATION = "30s"
k6 run loadtest/pos-api.js
```

Order push test (staging only):

```powershell
$env:SCENARIO = "orders"
$env:DEVICE_TOKEN = "<test-device-token>"
$env:PRODUCT_ID = "123"
$env:ORDER_VUS = "2"
$env:ORDER_DURATION = "30s"
k6 run loadtest/pos-api.js
```

## Options

| Variable | Default | Notes |
|---|---|---|
| `BASE_URL` | `http://127.0.0.1:8069` | API origin |
| `SCENARIO` | `health` | `health`, `catalog`, or `orders` |
| `DEVICE_TOKEN` | empty | Required for authenticated scenarios |
| `VUS` | `5` | Health/catalog virtual users |
| `DURATION` | `20s` | Health/catalog duration |
| `ORDER_VUS` | `1` | Order-push virtual users |
| `ORDER_DURATION` | `10s` | Order-push duration |
| `ORDER_QTY` | `1` | Quantity per order |
| `ORDER_PAUSE` | `1` | Seconds between order iterations |
| `PRODUCT_ID` | `0` | Product used for pushed orders |
| `PAYMENT_METHOD_ID` | `0` | Defaults to the cash method |

Thresholds are `checks > 99%`, `http_req_failed < 1%`, and request p95 < 800 ms.

## Local baseline

Read-only catalog test against local Odoo dev:

| Test | Requests | Failed | p95 |
|---|---:|---:|---:|
| 1 VU × 10s | 10 | 0 | ~105 ms |
| 5 VUs × 10s | 36 | 0 | ~1.14 s |

The 5-VU run initially exposed per-request lease writes; device authentication now throttles `last_seen` / lease touches to once per 30 seconds to avoid config row contention.

The p95 < 800 ms threshold still applies to the 5-VU run on local Odoo dev; production sizing should use a worker-enabled Odoo deployment.

Order push against the disposable load-test database:

| Test | Iterations | Failed | p95 |
|---|---:|---:|---:|
| 1 VU × 10s | 23 | 0 | ~320 ms |

Order push uses one VU per device/config. Concurrent VUs against the same POS config contend on Odoo's gap-less legal numbering sequence, which is not the production 1-device/1-config model. The API serializes order creation per config and retries sequence contention, but staging throughput tests should use separate configs for separate VUs.
