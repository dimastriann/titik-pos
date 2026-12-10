from odoo import fields

from .catalog_service import decode_cursor, encode_cursor

MAX_LIMIT = 500


def _serialize(partner):
    return {
        "id": partner.id,
        "name": partner.display_name,
        "phone": partner.phone or "",
        "email": partner.email or "",
        "active": partner.active,
        "updated_at": fields.Datetime.to_string(partner.write_date.replace(microsecond=0)),
    }


def create_customer(env, device, name, phone=None, email=None):
    name = (name or "").strip()
    if not name:
        raise ValueError("name is required.")
    partner = (
        env["res.partner"]
        .sudo()
        .create(
            {
                "name": name,
                "phone": (phone or "").strip() or False,
                "email": (email or "").strip() or False,
                "customer_rank": 1,
                "company_id": device.pos_config_id.company_id.id,
            }
        )
    )
    return _serialize(partner)


def get_customers(env, device, q=None, since=None, limit=100):
    limit = min(max(int(limit), 1), MAX_LIMIT)
    Partner = env["res.partner"].sudo().with_context(active_test=False)
    domain = [
        "|",
        ("company_id", "=", False),
        ("company_id", "=", device.pos_config_id.company_id.id),
        ("customer_rank", ">", 0),
    ]
    if q:
        domain += [
            "|",
            "|",
            ("name", "ilike", q),
            ("phone", "ilike", q),
            ("email", "ilike", q),
        ]

    if since:
        write_date, last_id = decode_cursor(since)
        records = Partner.search(domain).filtered(
            lambda record: (record.write_date.replace(microsecond=0), record.id) > (write_date, last_id)
        )
    else:
        records = Partner.search(domain)

    records = sorted(records, key=lambda record: (record.write_date.replace(microsecond=0), record.id))
    has_more = len(records) > limit
    records = records[:limit]
    items = [_serialize(partner) for partner in records]
    next_cursor = encode_cursor(records[-1].write_date.replace(microsecond=0), records[-1].id) if records else since
    return {"items": items, "next_cursor": next_cursor, "has_more": has_more}
