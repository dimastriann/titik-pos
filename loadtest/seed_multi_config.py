# ruff: noqa: F821  # `env` is injected by `odoo-bin shell`.

from datetime import timedelta

from odoo import Command, fields

company = env.company
admin = env.ref("base.user_admin", raise_if_not_found=False) or env.user
manager_group = env.ref("point_of_sale.group_pos_manager", raise_if_not_found=False)
if manager_group and manager_group not in admin.all_group_ids:
    admin.write({"group_ids": [Command.link(manager_group.id)]})

currency = company.currency_id
sale_journal = env["account.journal"].search([("type", "=", "sale"), ("company_id", "=", company.id)], limit=1)
if not sale_journal:
    sale_journal = env["account.journal"].create(
        {
            "name": "TitikPOS Load Sales",
            "type": "sale",
            "code": "LSLS",
            "company_id": company.id,
        }
    )

product = env["product.product"].search([("default_code", "=", "LOAD-COFFEE")], limit=1)
if not product:
    product = env["product.product"].create(
        {
            "name": "Load Test Coffee",
            "default_code": "LOAD-COFFEE",
            "list_price": 10000.0,
            "type": "consu",
            "sale_ok": True,
            "available_in_pos": True,
            "taxes_id": [Command.clear()],
        }
    )

now = fields.Datetime.now()
inputs = []
for label, code in [("A", "LOADA001"), ("B", "LOADB001")]:
    cash_journal = env["account.journal"].search(
        [
            ("type", "=", "cash"),
            ("company_id", "=", company.id),
            ("name", "=", f"TitikPOS Load Cash {label}"),
        ],
        limit=1,
    )
    if not cash_journal:
        cash_journal = env["account.journal"].create(
            {
                "name": f"TitikPOS Load Cash {label}",
                "type": "cash",
                "code": f"LC{label}",
                "company_id": company.id,
            }
        )
    payment_method = env["pos.payment.method"].search(
        [
            ("name", "=", f"TitikPOS Load Cash {label}"),
            ("company_id", "=", company.id),
        ],
        limit=1,
    )
    if not payment_method:
        payment_method = env["pos.payment.method"].create(
            {
                "name": f"TitikPOS Load Cash {label}",
                "type": "cash",
                "journal_id": cash_journal.id,
                "company_id": company.id,
            }
        )

    config_name = f"TitikPOS Load {label}"
    config = env["pos.config"].search([("name", "=", config_name), ("company_id", "=", company.id)], limit=1)
    if not config:
        config = env["pos.config"].create(
            {
                "name": config_name,
                "company_id": company.id,
                "currency_id": currency.id,
                "journal_id": sale_journal.id,
                "payment_method_ids": [Command.set([payment_method.id])],
            }
        )

    device = env["pos.sync.device"].search([("pos_config_id", "=", config.id)], limit=1)
    device_values = {
        "name": f"TitikPOS Load Device {label}",
        "user_id": admin.id,
        "pos_config_id": config.id,
        "active": True,
        "pairing_code": code,
        "pairing_code_expires_at": now + timedelta(days=30),
        "token_hash": False,
        "paired_at": False,
    }
    if device:
        device.write(device_values)
    else:
        device = env["pos.sync.device"].create(device_values)
    inputs.append(
        {
            "label": label,
            "config_id": config.id,
            "device_id": device.id,
            "pairing_code": code,
            "payment_method_id": payment_method.id,
            "product_id": product.id,
            "product_price": int(round(product.list_price * 10**currency.decimal_places)),
            "currency": currency.name,
        }
    )

env.cr.commit()
print("LOAD_INPUTS=" + repr(inputs))
