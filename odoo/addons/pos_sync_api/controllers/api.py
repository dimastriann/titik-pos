import json
import logging

from psycopg2.errors import SerializationFailure

from odoo import fields, http
from odoo.exceptions import UserError, ValidationError
from odoo.http import request

from ..services import (
    catalog_service,
    customer_service,
    order_service,
    return_service,
    session_service,
)

_logger = logging.getLogger(__name__)


def _json_error(code, message, status=400):
    return request.make_json_response(
        {"error": {"code": code, "message": message, "details": {}}},
        status=status,
    )


def _permissions(device):
    manager = bool(device.user_id.titikpos_is_pos_manager)
    return {
        "can_close_shift": manager,
        "can_refund": manager,
        "can_void": manager,
        "can_settings": manager,
        "can_reports": manager,
        "can_manage_cash": bool(device.user_id._has_cash_move_permission()),
        "can_approve_discount": manager,
    }


def _is_manager(device):
    return bool(device.user_id.titikpos_is_pos_manager)


def _coupon_payload(coupon, currency):
    factor = 10**currency.decimal_places
    return {
        "id": coupon.id,
        "code": coupon.code,
        "name": coupon.name,
        "discount_type": coupon.discount_type,
        "discount_value": (
            coupon.discount_value if coupon.discount_type == "percent" else int(round(coupon.discount_value * factor))
        ),
        "min_subtotal": int(round(coupon.min_subtotal * factor)),
        "usage_limit": coupon.usage_limit,
        "used_count": coupon.used_count,
        "valid_from": fields.Date.to_string(coupon.valid_from) if coupon.valid_from else None,
        "valid_until": fields.Date.to_string(coupon.valid_until) if coupon.valid_until else None,
    }


def _can_manage_cash(device):
    return bool(device.user_id._has_cash_move_permission())


class TitikPOSApi(http.Controller):
    @http.route(
        "/api/v1/health",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def health(self, **kwargs):
        return request.make_json_response(
            {
                "status": "ok",
                "service": "pos_sync_api",
                "version": "20.0.1.4.0",
            }
        )

    @http.route(
        "/api/v1/auth/pair",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def pair(self, **kwargs):
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")

        pairing_code = (body.get("pairing_code") or "").strip().upper()
        if not pairing_code:
            return _json_error("VALIDATION", "pairing_code is required.")

        result, error = request.env["pos.sync.device"].sudo().pair(pairing_code, body.get("device_info"))
        if error:
            request.env["pos.sync.audit"].sudo().log("pair_failed", detail=error)
        if error == "INVALID_PAIRING_CODE":
            return _json_error(error, "Pairing code is invalid or already used.", status=404)
        if error == "PAIRING_CODE_EXPIRED":
            return _json_error(error, "Pairing code has expired.", status=410)
        if error == "DEVICE_ALREADY_PAIRED":
            return _json_error(
                error,
                "An active device is already paired with this Point of Sale.",
                status=409,
            )

        device = result["device"]
        return request.make_json_response(
            {
                "device_uuid": device.device_uuid,
                "device_token": result["token"],
            }
        )

    @http.route(
        "/api/v1/config",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def config(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)

        config = device.pos_config_id
        currency = config.currency_id
        today = fields.Date.context_today(config)
        coupons = (
            request.env["pos.sync.coupon"]
            .sudo()
            .search(
                [
                    ("active", "=", True),
                    "|",
                    ("company_id", "=", False),
                    ("company_id", "=", config.company_id.id),
                    "|",
                    ("valid_from", "=", False),
                    ("valid_from", "<=", today),
                    "|",
                    ("valid_until", "=", False),
                    ("valid_until", ">=", today),
                ],
                order="code",
            )
        )
        return request.make_json_response(
            {
                "outlet": {"id": config.id, "name": config.name},
                "pos_config": {"id": config.id, "name": config.name, "uuid": config.uuid},
                "currency": {
                    "id": currency.id,
                    "name": currency.name,
                    "symbol": currency.symbol,
                    "decimal_places": currency.decimal_places,
                },
                "payment_methods": [
                    {"id": pm.id, "name": pm.name, "type": pm.type} for pm in config.payment_method_ids
                ],
                "tax_config": {
                    "price_include": config.iface_tax_included == "total",
                    "display": config.iface_tax_included,
                },
                "user": {
                    "id": device.user_id.id,
                    "name": device.user_id.name,
                    "login": device.user_id.login,
                },
                "permissions": _permissions(device),
                "coupons": [_coupon_payload(coupon, currency) for coupon in coupons],
            }
        )

    @http.route(
        "/api/v1/catalog/products",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def catalog_products(self, since=None, limit=100, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        try:
            limit = int(limit)
            data = catalog_service.get_products(
                request.env,
                since=since,
                limit=limit,
                currency=device.pos_config_id.currency_id,
            )
        except (TypeError, ValueError, KeyError):
            return _json_error("VALIDATION", "limit or cursor is invalid.")
        return request.make_json_response(data)

    @http.route(
        "/api/v1/customers",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def customers(self, q=None, since=None, limit=100, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        try:
            limit = int(limit)
            data = customer_service.get_customers(request.env, device, q=q, since=since, limit=limit)
        except (TypeError, ValueError, KeyError):
            return _json_error("VALIDATION", "limit or cursor is invalid.")
        return request.make_json_response(data)

    @http.route(
        "/api/v1/customers",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def create_customer(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")
        try:
            data = customer_service.create_customer(
                request.env,
                device,
                body.get("name"),
                body.get("phone"),
                body.get("email"),
            )
        except ValueError as exc:
            return _json_error("VALIDATION", str(exc), status=400)
        return request.make_json_response(data, status=201)

    @http.route(
        "/api/v1/sync/orders",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def sync_orders(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")

        orders = body.get("orders")
        if not isinstance(orders, list) or not orders:
            return _json_error("VALIDATION", "orders must be a non-empty list.")
        return request.make_json_response(order_service.sync_orders(request.env, device, orders))

    @http.route(
        "/api/v1/sync/returns",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def sync_returns(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        if not _is_manager(device):
            return _json_error("FORBIDDEN", "Only POS managers can create refunds.", status=403)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")

        returns = body.get("returns")
        if not isinstance(returns, list) or not returns:
            return _json_error("VALIDATION", "returns must be a non-empty list.")
        if not all(isinstance(item, dict) for item in returns):
            return _json_error("VALIDATION", "returns must contain objects.")
        return request.make_json_response(return_service.submit_returns(request.env, device, returns))

    @http.route(
        "/api/v1/sync/shifts/status",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def shift_status(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        return request.make_json_response(session_service.shift_status(device))

    @http.route(
        "/api/v1/sync/shifts/history",
        type="http",
        auth="none",
        methods=["GET"],
        csrf=False,
        save_session=False,
    )
    def shift_history(self, limit=20, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        if not _is_manager(device):
            return _json_error("FORBIDDEN", "Only POS managers can view shift history.", status=403)
        try:
            limit = int(limit)
        except (TypeError, ValueError):
            return _json_error("VALIDATION", "limit must be an integer.")
        return request.make_json_response(session_service.shift_history(device, limit))

    @http.route(
        "/api/v1/sync/shifts/open",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def shift_open(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")
        opening_balance = body.get("opening_balance")
        if opening_balance is None:
            return _json_error("VALIDATION", "opening_balance is required.")
        try:
            data = session_service.open_shift(
                request.env,
                device,
                opening_balance,
                body.get("notes"),
                body.get("session_uuid"),
            )
        except (UserError, ValidationError, ValueError) as exc:
            return _json_error("SHIFT_ERROR", str(exc), status=409)
        except Exception:  # noqa: BLE001
            _logger.exception("Shift open failed")
            return _json_error("SERVER_ERROR", "Unexpected error while opening shift.", status=500)
        return request.make_json_response(data)

    @http.route(
        "/api/v1/sync/shifts/cash",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def shift_cash(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        if not _can_manage_cash(device):
            return _json_error("FORBIDDEN", "Cash in/out requires POS manager or accounting access.", status=403)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")
        try:
            data = session_service.cash_move(
                request.env,
                device,
                body.get("type"),
                body.get("amount"),
                body.get("reason"),
            )
        except (UserError, ValidationError, ValueError) as exc:
            return _json_error("SHIFT_ERROR", str(exc), status=409)
        except Exception:  # noqa: BLE001
            _logger.exception("Cash move failed")
            return _json_error("SERVER_ERROR", "Unexpected error while recording cash.", status=500)
        return request.make_json_response(data)

    @http.route(
        "/api/v1/sync/shifts/close",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def shift_close(self, **kwargs):
        device = self._authenticate_device(touch=False)
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        if not _is_manager(device):
            return _json_error("FORBIDDEN", "Only POS managers can close a shift.", status=403)
        try:
            body = json.loads(request.httprequest.get_data(as_text=True) or "{}")
        except ValueError:
            return _json_error("VALIDATION", "Invalid JSON body.")
        payment_methods = body.get("payment_methods") or []
        if not isinstance(payment_methods, list) or not all(isinstance(item, dict) for item in payment_methods):
            return _json_error("VALIDATION", "payment_methods must be a list of objects.")
        try:
            data = session_service.close_shift(
                request.env,
                device,
                body.get("counted_cash"),
                payment_methods,
                body.get("session_uuid"),
            )
        except (UserError, ValidationError, ValueError) as exc:
            return _json_error("SHIFT_ERROR", str(exc), status=409)
        except SerializationFailure:
            raise
        except Exception:  # noqa: BLE001
            _logger.exception("Shift close failed")
            return _json_error("SERVER_ERROR", "Unexpected error while closing shift.", status=500)
        return request.make_json_response(data)

    @http.route(
        "/api/v1/sync/heartbeat",
        type="http",
        auth="none",
        methods=["POST"],
        csrf=False,
        save_session=False,
    )
    def heartbeat(self, **kwargs):
        device = self._authenticate_device()
        if not device:
            return _json_error("UNAUTHORIZED", "Invalid or missing device token.", status=401)
        device.touch_lease()
        return request.make_json_response(
            {
                "status": "ok",
                "lease_until": fields.Datetime.to_string(device.pos_config_id.sync_lease_until),
            }
        )

    def _authenticate_device(self, touch=True):
        header = request.httprequest.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return None
        token = header[7:].strip()
        if not token:
            return None
        return request.env["pos.sync.device"].sudo().authenticate(token, touch=touch)
