# Troubleshooting

## Device says Offline

- Check that the Odoo server is running and reachable from the device.
- Verify the server URL in **Settings → Sync**. Non-local servers must use HTTPS.
- The cached catalog and pending orders remain usable offline. Sync retries when the connection returns.

## Order is stuck in Review

Open **Review** to see the rejection code and message. Common causes:

| Code | Meaning |
|---|---|
| `PRICE_MISMATCH` | Catalog or tax data is stale; sync the catalog. |
| `STOCK_BLOCKED` | Odoo rejected stock for a product. |
| `SESSION_CLOSED` | No open POS session; open a shift. |
| `DISCOUNT_APPROVAL_REQUIRED` | Order discount above 20% needs a manager. |
| `COUPON_USED` | Coupon reached its usage limit. |
| `COUPON_INVALID` | Coupon is inactive, expired, or unavailable. |
| `COUPON_MIN_SUBTOTAL` | Order does not meet the coupon minimum spend. |
| `COUPON_MISMATCH` | Coupon value changed; reload configuration. |
| `SERVER_BUSY` | Odoo order sequence was busy; retry. |

After fixing the cause, choose **Retry**.

## Shift cannot close

- Ensure no draft orders remain.
- Check the counted amounts for every payment method.
- Review cash movements and cash corrections shown in the close dialog.
- Only a POS manager can close a shift.
- If an earlier close failed, verify the current cash breakdown before retrying. Failed closes are rolled back by the addon.

## Coupon is not visible

- Confirm the coupon is active and within its valid dates in Odoo.
- Restart or refresh the client configuration so `/config` receives the latest coupon list.
- Coupons at or above their usage limit appear as `USED`.

## Need help diagnosing an issue

Open **Data → Export diagnostics** and share the saved `titikpos-diagnostics-*.json` file with support. It reports versions, local counts, sync error codes, and outbox state without exposing tokens, customer data, or printer hosts.

## Receipt does not print

- Check the printer profile in **Settings → Printer**.
- For network printers, verify the host, TCP port 9100, and network reachability.
- The current desktop build can spool receipt bytes locally; direct hardware validation is still pending.
