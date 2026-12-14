import logging
import time

from psycopg2.errors import LockNotAvailable, SerializationFailure

from odoo import Command, fields
from odoo.exceptions import UserError, ValidationError

_logger = logging.getLogger(__name__)

MAX_CASHIER_ORDER_DISCOUNT = 20.0


def _order_discount_percent(order, currency):
    discount = order.get("order_discount") or {}
    value = float(discount.get("value") or 0)
    if value <= 0:
        return 0.0
    discount_type = discount.get("type")
    if discount_type == "percent":
        return value
    if discount_type == "amount":
        gross = sum(
            _to_major(line.get("unit_price"), currency) * float(line.get("qty") or 0)
            for line in order.get("lines") or []
        )
        if gross <= 0:
            return 0.0
        return (_to_major(value, currency) / gross) * 100
    return 0.0


def _assert_order_discount_allowed(device, order, currency):
    if device.user_id.titikpos_is_pos_manager:
        return
    if _coupon_code(order):
        return
    percent = _order_discount_percent(order, currency)
    if percent > MAX_CASHIER_ORDER_DISCOUNT:
        raise ValueError(f"DISCOUNT_APPROVAL_REQUIRED: order discount {percent:.2f}% exceeds the cashier limit.")


def _to_major(value, currency):
    return float(value or 0) / (10**currency.decimal_places)


def _coupon_code(order):
    discount = order.get("order_discount") or {}
    code = (discount.get("coupon_code") or "").strip()
    if code:
        return code
    reason = (discount.get("reason") or "").strip()
    if reason.lower().startswith("coupon:"):
        return reason.split(":", 1)[1].strip()
    return ""


def _subtotal_before_order_discount(order, currency):
    total = 0.0
    for line in order.get("lines") or []:
        price = _to_major(line.get("unit_price"), currency)
        qty = float(line.get("qty") or 0)
        discount = float(line.get("discount") or 0)
        total += price * qty * (1 - discount / 100.0)
    return total


def _coupon_for_order(env, device, order):
    code = _coupon_code(order)
    if not code:
        return env["pos.sync.coupon"]
    Coupon = env["pos.sync.coupon"].sudo()
    company = device.pos_config_id.company_id
    coupon = Coupon.search(
        [
            ("code", "=ilike", code),
            ("company_id", "in", [False, company.id]),
        ],
        limit=1,
    )
    if not coupon:
        raise ValueError(f"COUPON_INVALID: coupon {code} is not available.")
    env.cr.execute("SELECT id FROM pos_sync_coupon WHERE id = %s FOR UPDATE", (coupon.id,))

    today = fields.Date.context_today(coupon)
    if coupon.valid_from and coupon.valid_from > today:
        raise ValueError(f"COUPON_INVALID: coupon {code} is not active yet.")
    if coupon.valid_until and coupon.valid_until < today:
        raise ValueError(f"COUPON_INVALID: coupon {code} has expired.")

    subtotal = _subtotal_before_order_discount(order, coupon.currency_id)
    if subtotal < coupon.min_subtotal:
        raise ValueError(f"COUPON_MIN_SUBTOTAL: coupon {code} requires minimum spend.")

    discount = order.get("order_discount") or {}
    discount_type = discount.get("type")
    value = discount.get("value")
    if discount_type != coupon.discount_type:
        raise ValueError(f"COUPON_MISMATCH: coupon {code} discount type mismatch.")
    if coupon.discount_type == "percent":
        if float(value or 0) != coupon.discount_value:
            raise ValueError(f"COUPON_MISMATCH: coupon {code} discount value mismatch.")
    elif int(round(float(value or 0))) != int(round(coupon.discount_value * 10**coupon.currency_id.decimal_places)):
        raise ValueError(f"COUPON_MISMATCH: coupon {code} discount value mismatch.")

    if coupon.usage_limit:
        used = (
            env["pos.sync.coupon.redemption"]
            .sudo()
            .search_count(
                [
                    ("coupon_id", "=", coupon.id),
                    ("order_uuid", "!=", order.get("id")),
                ]
            )
        )
        if used >= coupon.usage_limit:
            raise ValueError(f"COUPON_USED: coupon {code} has reached its usage limit.")
    return coupon


def _redeem_coupon(env, device, order, saved_order):
    coupon = _coupon_for_order(env, device, order)
    if not coupon:
        return
    Redemption = env["pos.sync.coupon.redemption"].sudo()
    if Redemption.search_count([("order_uuid", "=", order.get("id"))]):
        return
    Redemption.create(
        {
            "coupon_id": coupon.id,
            "order_uuid": order.get("id"),
            "order_id": saved_order.id if saved_order else False,
            "device_id": device.id,
            "company_id": coupon.company_id.id,
            "discount_type": coupon.discount_type,
            "discount_value": coupon.discount_value,
        }
    )


def _resolve_payment_method(config, payment):
    methods = config.payment_method_ids
    raw_id = payment.get("payment_method_id")
    if raw_id:
        method = methods.filtered(lambda m: m.id == int(raw_id))
        if method:
            return method[:1]

    name = (payment.get("method") or "").strip().lower()
    if not name:
        return methods[:1]

    for method in methods:
        if method.name and method.name.lower() == name:
            return method

    if name in ("cash", "tunai"):
        return methods.filtered(lambda m: m.type == "cash")[:1]
    if name in ("bank", "card", "edc", "qris", "transfer", "kartu", "qr"):
        return methods.filtered(lambda m: m.type == "bank")[:1]
    return methods[:1]


def _order_discount_note(order, currency):
    discount = order.get("order_discount") or {}
    value = discount.get("value")
    if not value:
        return False
    discount_type = discount.get("type")
    if discount_type == "percent":
        label = f"{float(value):g}%"
    elif discount_type == "amount":
        label = currency.format(_to_major(value, currency))
    else:
        return False
    reason = (discount.get("reason") or "").strip()
    suffix = f" ({reason})" if reason else ""
    return f"TitikPOS order discount: {label}{suffix}"


def _build_lines(env, order, currency):
    lines = []
    total = 0.0
    total_tax = 0.0
    for raw in order.get("lines") or []:
        product_id = raw.get("product_id")
        if not product_id:
            raise ValueError("VALIDATION: product_id is required.")
        product = env["product.product"].browse(int(product_id)).exists()
        if not product:
            raise ValueError(f"VALIDATION: product {product_id} not found.")

        qty = float(raw.get("qty") or 0)
        if qty <= 0:
            raise ValueError("VALIDATION: qty must be greater than zero.")

        price_unit = _to_major(raw.get("unit_price"), currency)
        discount = float(raw.get("discount") or 0)
        tax_ids = raw.get("tax_ids")
        if tax_ids is None:
            tax_ids = product.taxes_id.ids
        tax_ids = [int(tax_id) for tax_id in tax_ids]
        taxes = env["account.tax"].browse(tax_ids)

        price = price_unit * (1 - discount / 100.0)
        tax_result = taxes.compute_all(price, currency, qty, product)
        total += tax_result["total_included"]
        total_tax += tax_result["total_included"] - tax_result["total_excluded"]
        lines.append(
            Command.create(
                {
                    "product_id": product.id,
                    "qty": qty,
                    "price_unit": price_unit,
                    "discount": discount,
                    "tax_ids": [Command.set(tax_ids)],
                    "price_subtotal": tax_result["total_excluded"],
                    "price_subtotal_incl": tax_result["total_included"],
                }
            )
        )
    if not lines:
        raise ValueError("VALIDATION: at least one line is required.")
    return lines, total, total_tax


def _build_order(env, device, order):
    config = device.pos_config_id
    session = config.current_session_id
    if not session or session.state != "opened":
        raise ValueError("SESSION_CLOSED: no open POS session for this device.")

    currency = config.currency_id
    _assert_order_discount_allowed(device, order, currency)
    _coupon_for_order(env, device, order)
    totals = order.get("totals") or {}
    payments = order.get("payments") or []
    if not payments:
        raise ValueError("VALIDATION: at least one payment is required.")

    lines, odoo_total, odoo_tax = _build_lines(env, order, currency)
    client_total = _to_major(totals.get("total"), currency)
    if currency.compare_amounts(odoo_total, client_total) != 0:
        raise ValueError(
            f"PRICE_MISMATCH: order total mismatch (client {client_total}, Odoo {odoo_total}). Sinkronkan katalog."
        )

    payment_commands = []
    paid = 0.0
    for raw in payments:
        method = _resolve_payment_method(config, raw)
        if not method:
            raise ValueError("VALIDATION: payment method not found.")
        amount = _to_major(raw.get("amount"), currency)
        paid += amount
        payment_commands.append(
            Command.create(
                {
                    "amount": amount,
                    "name": raw.get("reference") or fields.Datetime.to_string(fields.Datetime.now()),
                    "payment_method_id": method.id,
                }
            )
        )

    if currency.compare_amounts(paid, odoo_total) < 0:
        raise ValueError(f"VALIDATION: payment amount is less than Odoo order total (paid {paid}, total {odoo_total}).")

    partner_id = order.get("customer_id") or False
    if partner_id:
        partner = env["res.partner"].browse(int(partner_id)).exists()
        partner_id = partner.id if partner else False

    return {
        "uuid": order["id"],
        "session_id": session.id,
        "user_id": device.user_id.id,
        "partner_id": partner_id,
        "pricelist_id": config.pricelist_id.id or False,
        "fiscal_position_id": config.default_fiscal_position_id.id or False,
        "amount_paid": paid,
        "amount_return": odoo_total - paid,
        "amount_tax": odoo_tax,
        "amount_total": odoo_total,
        "state": "paid",
        "to_invoice": bool(order.get("to_invoice", False)),
        "general_customer_note": order.get("note") or False,
        "internal_note": _order_discount_note(order, currency),
        "lines": lines,
        "payment_ids": payment_commands,
    }


def _rejection_code(message):
    text = str(message).upper()
    for code in (
        "DISCOUNT_APPROVAL_REQUIRED",
        "COUPON_INVALID",
        "COUPON_MIN_SUBTOTAL",
        "COUPON_MISMATCH",
        "COUPON_USED",
    ):
        if code in text:
            return code
    if "PRICE_MISMATCH" in text or "TOTAL MISMATCH" in text:
        return "PRICE_MISMATCH"
    if "STOCK" in text:
        return "STOCK_BLOCKED"
    if "SESSION_CLOSED" in text:
        return "SESSION_CLOSED"
    return "ORDER_REJECTED"


def sync_orders(env, device, orders):
    results = []
    env.cr.execute(
        "SELECT pg_advisory_xact_lock(%s, %s)",
        (0x544954, device.pos_config_id.id),
    )
    user_env = env["pos.order"].with_user(device.user_id.id).sudo().env
    PosOrder = user_env["pos.order"]
    for order in orders:
        order_uuid = order.get("id")
        if not order_uuid:
            results.append(
                {
                    "id": None,
                    "status": "rejected",
                    "code": "VALIDATION",
                    "message": "Order id is required.",
                }
            )
            continue

        before = PosOrder.search([("uuid", "=", order_uuid)], limit=1)
        attempt = 0
        rejected = False
        while True:
            try:
                with user_env.cr.savepoint():
                    odoo_order = _build_order(user_env, device, order)
                    PosOrder.sync_from_ui([odoo_order])
                    saved_for_coupon = PosOrder.search([("uuid", "=", order_uuid)], limit=1)
                    _redeem_coupon(user_env, device, order, saved_for_coupon)
                break
            except (LockNotAvailable, SerializationFailure):
                if attempt < 4:
                    attempt += 1
                    time.sleep(0.05 * attempt)
                    continue
                results.append(
                    {
                        "id": order_uuid,
                        "status": "rejected",
                        "code": "SERVER_BUSY",
                        "message": "Odoo order sequence is busy; retry the order.",
                    }
                )
                rejected = True
                break
            except (UserError, ValidationError, ValueError) as exc:
                results.append(
                    {
                        "id": order_uuid,
                        "status": "rejected",
                        "code": _rejection_code(exc),
                        "message": str(exc),
                    }
                )
                rejected = True
                break
            except Exception:  # noqa: BLE001
                _logger.exception("Order sync failed for %s", order_uuid)
                results.append(
                    {
                        "id": order_uuid,
                        "status": "rejected",
                        "code": "SERVER_ERROR",
                        "message": "Unexpected error while syncing order.",
                    }
                )
                rejected = True
                break
        if rejected:
            continue

        saved = PosOrder.search([("uuid", "=", order_uuid)], limit=1)
        if saved and saved.name == "/":
            saved.write({"name": saved._compute_order_name()})
        status = "duplicate" if before and before.state != "draft" else "accepted"
        results.append(
            {
                "id": order_uuid,
                "status": status,
                "server_order_id": saved.id if saved else False,
                "server_name": saved.name if saved else False,
                "server_reference": saved.pos_reference if saved else False,
                "line_ids": saved.lines.sorted("id").mapped("id") if saved else [],
                "state": saved.state if saved else False,
            }
        )
    return {"results": results}
