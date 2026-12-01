import base64
import json

from odoo import fields

MAX_LIMIT = 500


def encode_cursor(record):
    payload = {
        "v": 1,
        "write_date": fields.Datetime.to_string(record.write_date),
        "id": record.id,
    }
    return base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")


def decode_cursor(cursor):
    padding = "=" * (-len(cursor) % 4)
    payload = json.loads(base64.urlsafe_b64decode((cursor + padding).encode()).decode())
    return fields.Datetime.to_datetime(payload["write_date"]), int(payload["id"])


def _serialize(product, currency):
    factor = 10**currency.decimal_places
    return {
        "id": product.id,
        "name": product.display_name,
        "default_code": product.default_code or "",
        "barcode": product.barcode or "",
        "price": int(round(product.lst_price * factor)),
        "currency": currency.name,
        "tax_ids": product.taxes_id.ids,
        "category_ids": product.pos_categ_ids.ids,
        "active": product.active,
        "available_in_pos": product.available_in_pos,
        "updated_at": fields.Datetime.to_string(product.write_date),
    }


def get_products(env, since=None, limit=100, currency=None):
    limit = min(max(int(limit), 1), MAX_LIMIT)
    Product = env["product.product"].sudo().with_context(active_test=False)
    currency = currency or env["res.company"].sudo().search([], limit=1).currency_id

    if since:
        write_date, last_id = decode_cursor(since)
        domain = [
            "|",
            ("write_date", ">", write_date),
            "&",
            ("write_date", "=", write_date),
            ("id", ">", last_id),
        ]
    else:
        domain = [("available_in_pos", "=", True), ("active", "=", True)]

    records = Product.search(domain, order="write_date asc, id asc", limit=limit + 1)
    has_more = len(records) > limit
    records = records[:limit]

    items = [_serialize(product, currency) for product in records]
    next_cursor = encode_cursor(records[-1]) if records else since
    return {"items": items, "next_cursor": next_cursor, "has_more": has_more}
