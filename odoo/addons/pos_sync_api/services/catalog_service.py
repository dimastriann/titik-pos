import base64
import json

from odoo import fields

MAX_LIMIT = 500


def _record_write_date(record):
    write_date = record.write_date.replace(microsecond=0)
    template_date = record.product_tmpl_id.write_date
    if template_date:
        template_date = template_date.replace(microsecond=0)
        if template_date > write_date:
            return template_date
    return write_date


def encode_cursor(write_date, record_id):
    payload = {
        "v": 1,
        "write_date": fields.Datetime.to_string(write_date),
        "id": record_id,
    }
    return base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode().rstrip("=")


def decode_cursor(cursor):
    padding = "=" * (-len(cursor) % 4)
    payload = json.loads(base64.urlsafe_b64decode((cursor + padding).encode()).decode())
    return fields.Datetime.to_datetime(payload["write_date"]), int(payload["id"])


def _image_data(product):
    image = product.image_128
    if not image or not image.size:
        return ""
    return f"data:{image.mimetype};base64,{image.to_base64()}"


def _serialize(product, currency):
    factor = 10**currency.decimal_places
    return {
        "id": product.id,
        "name": product.display_name,
        "default_code": product.default_code or "",
        "barcode": product.barcode or "",
        "image": _image_data(product),
        "price": int(round(product.lst_price * factor)),
        "currency": currency.name,
        "tax_ids": product.taxes_id.ids,
        "taxes": [
            {
                "id": tax.id,
                "name": tax.name,
                "amount": tax.amount,
                "amount_type": tax.amount_type,
                "price_include": tax.price_include,
                "include_base_amount": tax.include_base_amount,
            }
            for tax in product.taxes_id
        ],
        "category_ids": product.pos_categ_ids.ids,
        "category_names": product.pos_categ_ids.mapped("name"),
        "active": product.active,
        "available_in_pos": product.available_in_pos,
        "updated_at": fields.Datetime.to_string(_record_write_date(product)),
    }


def get_products(env, since=None, limit=100, currency=None):
    limit = min(max(int(limit), 1), MAX_LIMIT)
    Product = env["product.product"].sudo().with_context(active_test=False)
    currency = currency or env["res.company"].sudo().search([], limit=1).currency_id

    if since:
        write_date, last_id = decode_cursor(since)
        records = Product.search([])
        records = records.filtered(lambda record: (_record_write_date(record), record.id) > (write_date, last_id))
    else:
        records = Product.search([("available_in_pos", "=", True), ("active", "=", True)])

    records = sorted(records, key=lambda record: (_record_write_date(record), record.id))
    has_more = len(records) > limit
    records = records[:limit]

    items = [_serialize(product, currency) for product in records]
    next_cursor = encode_cursor(_record_write_date(records[-1]), records[-1].id) if records else since
    return {"items": items, "next_cursor": next_cursor, "has_more": has_more}
