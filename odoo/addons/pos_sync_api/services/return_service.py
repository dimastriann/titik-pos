import logging

from odoo import _

_logger = logging.getLogger(__name__)


def _error_code(message):
    text = str(message).upper()
    if "SESSION" in text or "OPEN A SESSION" in text:
        return "SESSION_CLOSED"
    if "STOCK" in text:
        return "STOCK_BLOCKED"
    return "RETURN_REJECTED"


def submit_returns(env, device, returns):
    results = []
    user_env = env["pos.order"].with_user(device.user_id.id).sudo().env
    PosOrder = user_env["pos.order"]

    for raw in returns:
        return_id = raw.get("id")
        order_uuid = raw.get("order_uuid")
        if not return_id or not order_uuid:
            results.append(
                {
                    "id": return_id,
                    "status": "rejected",
                    "code": "VALIDATION",
                    "message": "Return id and order_uuid are required.",
                }
            )
            continue

        existing = PosOrder.search([("titikpos_return_id", "=", return_id)], limit=1)
        if existing:
            results.append(
                {
                    "id": return_id,
                    "status": "duplicate",
                    "server_order_id": existing.id,
                    "server_name": existing.name,
                    "server_reference": existing.pos_reference,
                    "amount_total": existing.amount_total,
                }
            )
            continue

        order = PosOrder.search(
            [
                ("uuid", "=", order_uuid),
                ("config_id", "=", device.pos_config_id.id),
                ("state", "in", ("paid", "done")),
            ],
            limit=1,
        )
        if not order:
            results.append(
                {
                    "id": return_id,
                    "status": "rejected",
                    "code": "ORDER_NOT_FOUND",
                    "message": _("Original paid order was not found for this device."),
                }
            )
            continue

        raw_line_ids = raw.get("line_ids") or []
        if not isinstance(raw_line_ids, list) or any(
            not isinstance(line_id, int) or isinstance(line_id, bool) for line_id in raw_line_ids
        ):
            results.append(
                {
                    "id": return_id,
                    "status": "rejected",
                    "code": "VALIDATION",
                    "message": "line_ids must be a list of integer order line ids.",
                }
            )
            continue
        selected_ids = set(raw_line_ids)
        if selected_ids:
            available = order.lines.filtered(lambda line: line.qty > line.refunded_qty)
            selected = available.filtered(lambda line, ids=selected_ids: line.id in ids)
            if not selected or len(selected) != len(selected_ids):
                results.append(
                    {
                        "id": return_id,
                        "status": "rejected",
                        "code": "RETURN_REJECTED",
                        "message": "Selected order lines are not available for refund.",
                    }
                )
                continue

        try:
            with user_env.cr.savepoint():
                refund = order._refund()
                if selected_ids:
                    refund.lines.filtered(
                        lambda line, ids=selected_ids: line.refunded_orderline_id.id not in ids
                    ).unlink()
                    refund._compute_prices()
                refund.write(
                    {
                        "titikpos_return_id": return_id,
                        "internal_note": raw.get("reason") or _("TitikPOS client refund"),
                    }
                )
        except Exception as exc:  # noqa: BLE001
            _logger.exception("Return sync failed for %s", return_id)
            results.append(
                {
                    "id": return_id,
                    "status": "rejected",
                    "code": _error_code(exc),
                    "message": str(exc),
                }
            )
            continue

        results.append(
            {
                "id": return_id,
                "status": "accepted",
                "server_order_id": refund.id,
                "server_name": refund.name,
                "server_reference": refund.pos_reference,
                "amount_total": refund.amount_total,
            }
        )
    return {"results": results}
