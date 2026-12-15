# Opening & Closing Shifts

A shift is an Odoo POS session linked to the device's `pos.config`. The client keeps selling offline during an open shift, then reconciles with Odoo.

## Open a shift

1. Start TitikPOS. If the last shift is closed, the start-register screen appears.
2. Enter the opening cash balance.
3. Choose **Open shift** while online, or **Continue offline** if needed.
4. Opening cash is shown as **Opening cash** in the shift controls.

## Close a shift

Managers can close the active shift. Cashiers see the close action disabled and Odoo rejects close requests from non-manager devices.

1. Open the actions menu and choose **Close shift**.
2. Review the order count and payment methods.
3. Count physical cash and enter the counted amount for each method.
4. Check the difference for each method and the total.
5. Choose **Close**.

For cash, the expected amount is shown as:

```text
Opening cash + Cash sales + Cash movements = Expected cash
```

Cash corrections and cash in/out movements are listed separately. A difference is the counted amount minus the expected amount.

!!! warning "Pending orders"
    If local orders are still waiting for sync, close the shift only after reviewing the pending count. Odoo closing can fail while draft orders or accounting issues remain.

## Cash in and out

Managers or users with cash movement permission can record **Cash in** or **Cash out** from the actions menu. Each movement stores a reason and appears in the closing breakdown.

## Shift history

Managers can open **Data → Shift history** to review recent sessions, including opening cash, orders, sales, closing cash, and cash difference. The daily report can be exported as CSV.
