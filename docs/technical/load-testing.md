# Load Testing

The `loadtest/` directory contains k6 scenarios for the canonical API: health, catalog sync, and order push.

## Setup

- Use a disposable Odoo database and a separate HTTP port; never load-test the live POS database.
- Provision a device/session for the target POS configuration and pass the server URL/token through environment variables.
- Run with `k6 run loadtest/pos-api.js`.

## Local baseline

Measured on the local Odoo 20 dev database:

| Scenario | Load | p95 | Failures |
|---|---|---|---|
| Catalog sync | 1 VU | ~105 ms | 0 |
| Catalog sync | 5 VUs | ~1.14 s | 0 |
| Order push | 1 VU | ~320 ms | 0 |

Order push is serialized per POS configuration. Concurrent orders against the same config exercise the advisory lock and sequence retry path; expected production topology is one device per config.

## Protections

- Read-only device requests are throttled to avoid unnecessary database writes.
- A 30-second lease-touch interval keeps the active session lease fresh without writing on every request.
- `no_gap` sequence contention is handled with a per-config advisory lock and retryable `SERVER_BUSY` responses.

See [`loadtest/README.md`](https://github.com/dimastriann/titik-pos/blob/main/loadtest/README.md) for scenario variables and commands.
