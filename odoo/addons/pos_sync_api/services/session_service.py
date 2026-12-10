import logging

from odoo import fields

_logger = logging.getLogger(__name__)


def _to_major(value, currency):
    return float(value or 0) / (10**currency.decimal_places)


def _to_minor(value, currency):
    return int(round(float(value or 0) * 10**currency.decimal_places))


def _session_env(env, device):
    return env["pos.session"].with_user(device.user_id.id).sudo().env


def _session_payload(session):
    return {
        "id": session.id,
        "name": session.name,
        "state": session.state,
        "config_id": session.config_id.id,
        "currency": session.currency_id.name,
        "opening_balance": int(round(session.opening_balance * 10**session.currency_id.decimal_places)),
    }


def _previous_closing_balance(device, config):
    session = (
        device.env["pos.session"]
        .sudo()
        .search(
            [("config_id", "=", config.id), ("state", "=", "closed")],
            order="stop_at desc, id desc",
            limit=1,
        )
    )
    if not session or not session.bank_statement_id:
        return 0
    statement = session.bank_statement_id
    value = statement.balance_end_real or statement.balance_end or 0
    return _to_minor(value, config.currency_id)


def _datetime_string(value):
    return fields.Datetime.to_string(value) if value else None


def shift_history(device, limit=20):
    limit = min(max(int(limit), 1), 50)
    config = device.pos_config_id
    currency = config.currency_id
    sessions = (
        device.env["pos.session"]
        .sudo()
        .search(
            [("config_id", "=", config.id)],
            order="start_at desc, id desc",
            limit=limit,
        )
    )
    items = []
    for session in sessions:
        orders = session.order_ids.filtered(lambda order: order.state in ("paid", "done", "invoiced"))
        statement = session.bank_statement_id
        opening = _to_minor(session.opening_balance, currency)
        closing = None
        difference = None
        if session.state == "closed" and statement:
            closing = _to_minor(statement.balance_end_real or 0, currency)
            expected = _to_minor(statement.balance_end or 0, currency)
            difference = closing - expected
        items.append(
            {
                "id": session.id,
                "name": session.name,
                "state": session.state,
                "cashier_name": session.user_id.name or "",
                "start_at": _datetime_string(session.start_at),
                "stop_at": _datetime_string(session.stop_at),
                "opening_balance": opening,
                "closing_balance": closing,
                "closing_difference": difference,
                "order_count": len(orders),
                "sales": _to_minor(sum(orders.mapped("amount_total")), currency),
            }
        )
    return {"items": items}


def shift_status(device):
    config = device.pos_config_id
    currency = config.currency_id
    previous_closing_balance = _previous_closing_balance(device, config)
    session = config.current_session_id
    if not session:
        return {
            "status": "closed",
            "session": None,
            "closing": None,
            "previous_closing_balance": previous_closing_balance,
        }

    payload = _session_payload(session)
    closing = None
    try:
        control = session.with_user(device.user_id.id).get_closing_control_data()
        cash = control.get("default_cash_details") or {}
        cash_moves = [
            {
                "id": move.get("id"),
                "name": move.get("name"),
                "amount": _to_minor(move.get("amount"), currency),
                "date": move.get("date"),
                "cashier_name": move.get("cashier_name"),
            }
            for move in cash.get("moves") or []
        ]
        cash_moves_total = sum(move["amount"] for move in cash_moves)
        cash_sales = _to_minor(cash.get("payment_amount"), currency)
        cash_suggested = payload["opening_balance"] + cash_sales + cash_moves_total
        payload["cash_sales"] = cash_sales
        payload["cash_moves_total"] = cash_moves_total
        payload["suggested_cash"] = cash_suggested
        closing = {
            "order_count": (control.get("orders_details") or {}).get("quantity", 0),
            "order_amount": _to_minor((control.get("orders_details") or {}).get("amount"), currency),
            "cash": {
                "payment_method_id": cash.get("id"),
                "name": cash.get("name"),
                "sales": cash_sales,
                "opening": payload["opening_balance"],
                "moves_total": cash_moves_total,
                "moves": cash_moves,
                "suggested": cash_suggested,
            },
            "methods": [
                {
                    "payment_method_id": item.get("id"),
                    "name": item.get("name"),
                    "type": item.get("type"),
                    "sales": _to_minor(item.get("amount"), currency),
                    "payment_count": item.get("number", 0),
                    "suggested": _to_minor(item.get("amount"), currency),
                }
                for item in control.get("non_cash_payment_methods") or []
            ],
        }
    except Exception:  # noqa: BLE001
        _logger.exception("Failed to compute suggested cash for session %s", session.id)
        payload["cash_sales"] = None
        payload["suggested_cash"] = None
    return {
        "status": "open",
        "session": payload,
        "closing": closing,
        "previous_closing_balance": previous_closing_balance,
    }


def open_shift(env, device, opening_balance, notes=None, session_uuid=None):
    user_env = _session_env(env, device)
    config = user_env["pos.config"].with_context(titikpos_api=True).browse(device.pos_config_id.id)
    device.touch_lease()
    session = config.current_session_id
    if not session:
        config.open_session_if_not_opened()
        session = config.current_session_id
    if not session:
        raise ValueError("SESSION_OPEN_FAILED: unable to open a POS session.")

    if session.state == "opening_control":
        session.set_opening_control(_to_major(opening_balance, config.currency_id), notes or "")
        status = "opened"
    elif session.state == "opened":
        status = "already_open"
    else:
        raise ValueError(f"SESSION_STATE_INVALID: session is {session.state}.")

    return {"status": status, "session_uuid": session_uuid, "session": _session_payload(session)}


def cash_move(env, device, movement_type, amount, reason=None):
    if movement_type not in ("in", "out"):
        raise ValueError("VALIDATION: type must be 'in' or 'out'.")
    config = device.pos_config_id
    session = config.with_user(device.user_id.id).current_session_id
    if not session or session.state != "opened":
        raise ValueError("SESSION_CLOSED: no open POS session for this device.")
    amount_major = _to_major(amount, config.currency_id)
    if amount_major <= 0:
        raise ValueError("VALIDATION: amount must be greater than zero.")
    cashier = device.user_id
    session.with_user(cashier.id).try_cash_in_out(
        movement_type,
        amount_major,
        reason or "",
        cashier.partner_id.id,
    )
    return {
        "status": "ok",
        "type": movement_type,
        "amount": amount,
        "reason": reason or "",
    }


def close_shift(env, device, counted_cash=None, payment_methods=None, session_uuid=None):
    user_env = _session_env(env, device)
    config = user_env["pos.config"].browse(device.pos_config_id.id)
    session = config.current_session_id
    if not session or session.state != "opened":
        raise ValueError("SESSION_CLOSED: no open POS session for this device.")

    currency = config.currency_id
    closing = {}
    cash_method = config._get_cash_payment_method()
    if counted_cash is not None and cash_method:
        closing[str(cash_method.id)] = _to_major(counted_cash, currency)
    for item in payment_methods or []:
        method_id = item.get("payment_method_id")
        if not method_id:
            continue
        closing[str(int(method_id))] = _to_major(item.get("amount"), currency)

    closing_data = session.get_closing_control_data()
    with user_env.cr.savepoint():
        result = session.close_session_from_ui(closing)
        if not result or not result.get("status"):
            reason = (result or {}).get("message") or "Unable to close session."
            raise ValueError(f"SESSION_CLOSE_FAILED: {reason}")

    config.write({"sync_lease_until": False})

    return {
        "status": "closed",
        "session_uuid": session_uuid,
        "session": _session_payload(session),
        "closing": closing_data,
    }
