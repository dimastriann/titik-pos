# Payments

![TitikPOS payment screen with split payment and numpad](../assets/screenshots/payment.png)

Choose **Pay** or press **F4** to open the payment screen.

## Payment methods

Odoo payment methods appear as cash, bank/card/QRIS, pay-later, or online methods. The first cash method is selected by default when available.

- For cash, enter the received amount and review the change.
- For non-cash methods, enter the amount and an optional transaction reference.
- Split a payment across multiple methods by adding another method and entering its amount.
- Use the quick cash buttons or the numpad to fill the amount.

The order can be submitted when every payment row has a method, a positive amount, and the total paid covers the order total.

## Saving and sync

Payment creates a local order, lines, payments, and outbox payload in one SQLite transaction. The order is then pushed to Odoo.

- **Pending:** saved locally and waiting for sync.
- **Synced:** accepted by Odoo; receipt switches to the Odoo order reference and receipt number.
- **Needs review:** rejected by Odoo; open **Review** to inspect the reason and retry.

If Odoo is unavailable, keep selling. Pending orders sync automatically when the connection returns.

## Receipts

After payment, the receipt screen shows the order, lines, totals, payment method, tendered amount, and change. Use **Print receipt** to generate an ESC/POS byte stream. For synced orders, a marked fiscal copy can be printed using the Odoo legal receipt number.

![TitikPOS receipt with the Odoo legal reference after sync](../assets/screenshots/receipt.png)

!!! note "Hardware"
    The current build can save receipt bytes to a local spool file and send to a configured network printer. Direct USB/serial hardware validation is pending.
