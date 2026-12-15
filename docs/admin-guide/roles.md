# Roles & Permissions

TitikPOS follows the Odoo user's POS groups. The `/api/v1/config` response exposes the effective permissions, and the UI hides unavailable actions.

| Capability | Cashier | POS manager |
|---|---|---|
| Sell and take payments | Yes | Yes |
| Apply line/order discounts up to 20% | Yes | Yes |
| Apply discounts above 20% | No | Yes |
| Refund synced orders | No | Yes |
| Void local orders | No | Yes |
| Open a shift | Yes | Yes |
| Close a shift | No | Yes |
| View reports, shift history, export CSV | No | Yes |
| Cash in/out | Permission-based | Yes |
| Change settings and printer profile | No | Yes |

Manager status comes from `point_of_sale.group_pos_manager`. Cash movement permission follows the user's Odoo accounting/cash access.

Server enforcement is independent of the UI: manager-only refund, close-shift, cash movement, and discount-limit checks are applied in the Odoo addon.

See also [Security](../technical/security.md).
