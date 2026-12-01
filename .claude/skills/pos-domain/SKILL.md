---
name: pos-domain
description: TitikPOS domain rules — order lifecycle, offline-first sync, idempotency, numbering, tax/rounding, sessions, membership, receipts, discounts/coupons, reports, and customer display. Use when designing or changing POS behavior, data models, or flows.
---

# POS Domain — TitikPOS

## Invariants

1. **Offline-first**: sale, payment, receipt, and shift must work without network.
2. **Idempotent**: client order `uuid` is the idempotency key; retries never duplicate.
3. **Local write first**: SQLite transaction (order + lines + payments + outbox) before sync.
4. **Server authority** for prices/taxes/legal numbers; client totals are provisional.
5. **Append-only orders**: no editing after paid; corrections use void/refund.
6. **1 device = 1 `pos.config` = 1 `pos.session`**.
7. **No cloud/AI in the transaction path**; AI is assistive only.

## Order lifecycle

```
DRAFT → PENDING_PAYMENT → PAID → SYNCED
                         │        └─ REFUND / PARTIAL_REFUND
                         └─ VOID

Client: local_pending → sent → accepted | duplicate
                          └─ retryable(backoff) → sent
                          └─ fatal → needs_review
```

## Numbering

- Local provisional: `PRV-<outlet>-<device>-<yyyymmdd>-<seq>` (unique per device).
- Legal number from Odoo (`pos.order.name`); invoice from `account.move`.
- Store mapping `client_uuid → legal name`; allow fiscal reprint.
- e-Faktur only online, after sync.

## Money & tax

- Integer minor units (`i64`); never float for totals.
- PPN default 11%; configurable.
- Match Odoo rounding (`tax_calculation_rounding_method`); server recomputes.
- On mismatch beyond tolerance: flag `PRICE_MISMATCH`, use server amount, notify cashier.

## Sessions & cash

- Open/close shift can happen offline; reconcile at sync.
- Track opening cash, cash in/out, expected cash, counted cash, difference.
- Odoo v20: `set_opening_control()` and `close_session_from_ui()`.

## Membership & loyalty

- Member has tier, points, vouchers.
- Points/vouchers are applied before payment; server validates at sync.
- Customer display shows member info when an order has a customer.

## Discounts & coupons

- Discount per order or per line; reasons: promo, member, manual, compensation.
- Manual discount above threshold needs supervisor approval + audit log.
- Coupons validated server-side; mark used only after paid + synced.

## Reports & receipts

- Daily report: sales, tax, discounts, payments, top products, cash reconciliation.
- Receipt: merchant brand, items, totals, payment, change, QR, provisional/legal number.
- Email receipt: PDF attachment, resend from order list.

## Definition of Done

- [ ] Offline path tested.
- [ ] Idempotent replay tested.
- [ ] Money/tax rounding matches Odoo.
- [ ] Audit trail for sensitive actions.
- [ ] Docs updated.
