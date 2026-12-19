# Selling, Discounts & Coupons

![TitikPOS selling screen with catalog and cart](../assets/screenshots/pos-selling.png)

## Catalog and search

- Search products by name, SKU, or barcode.
- Filter products with POS category tabs.
- Exact barcode/SKU matches take priority over partial text.
- Product cards show a cached 128px image when Odoo provides one.

## Cart

Tap a product to add it. Each order line shows the product, line total, unit price, discount, quantity controls, and remove action.

- Use `−` and `+` for quick quantity changes.
- Tap the quantity value to edit it with the shared numpad. Changes apply live; there is no separate Apply button.
- Tap **Discount** on a line to edit the line discount percentage.
- The line being edited is highlighted.

## Order discount

Choose **Order discount** in the cart header.

- **Percent** applies a percentage to the whole order before tax.
- **Amount** applies a fixed rupiah amount, distributed proportionally across lines.
- Reasons: Promo, Member, Manual, Compensation.
- Cashiers can apply up to 20%. Higher discounts require a POS manager. Odoo also rejects over-limit discounts from non-manager devices.
- The discount is sent as effective line discounts for total calculation and recorded in the Odoo order internal note.

## Coupons

Coupons are managed in Odoo under **Point of Sale → Configuration → TitikPOS Coupons** and cached with the device configuration.

1. Choose **Coupon** in the cart header.
2. Search or scan a coupon code.
3. Select a valid coupon. Coupons below minimum spend show `MIN`; exhausted coupons show `USED`.
4. Choose **Use coupon**.

Coupon redemption is validated when the order syncs. A limited-use coupon creates one redemption record per order; a second order using the same exhausted coupon is rejected with `COUPON_USED` and appears in **Review**.

## Customers

Open the customer selector to search cached customers by name, phone, or email. Use **+ Member Baru** to create a customer in Odoo; the new customer is added to the local cache and selected for the order.

## Hold and resume

Choose **Hold order** to save the cart as a local draft with its items, customer, note, and order discount. Resume or discard drafts from the cart panel or the Orders page. Held orders do not send data to Odoo until paid.

## Order note

Add a general note such as `less sugar, no ice`. It is saved locally, shown on the receipt and customer display, and synced to the Odoo order customer note.
