import secrets
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from odoo import Command
from odoo.exceptions import UserError, ValidationError
from odoo.tests import HttpCase, tagged


@tagged("post_install", "-at_install")
class TestPosSyncApi(HttpCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.set_registry_readonly_mode(False)
        cls.company = cls.env.company
        cls.currency = cls.company.currency_id
        cls.user = cls.env.ref("base.user_admin", raise_if_not_found=False) or cls.env.user
        group = cls.env.ref("point_of_sale.group_pos_manager", raise_if_not_found=False)
        if group:
            cls.user.write({"group_ids": [Command.link(group.id)]})

        suffix = secrets.token_hex(3).upper()
        cash_journal = cls.env["account.journal"].create(
            {
                "name": f"TitikPOS Test Cash {suffix}",
                "type": "cash",
                "code": f"T{suffix[:2]}",
                "company_id": cls.company.id,
            }
        )
        cls.payment_method = cls.env["pos.payment.method"].create(
            {
                "name": f"TitikPOS Test Cash {suffix}",
                "type": "cash",
                "journal_id": cash_journal.id,
                "company_id": cls.company.id,
            }
        )

        cls.sale_journal = cls.env["account.journal"].search(
            [("type", "=", "sale"), ("company_id", "=", cls.company.id)], limit=1
        )
        if not cls.sale_journal:
            cls.sale_journal = cls.env["account.journal"].create(
                {
                    "name": f"TitikPOS Test Sales {suffix}",
                    "type": "sale",
                    "code": f"S{suffix[:2]}",
                    "company_id": cls.company.id,
                }
            )

        cls.pos_config = cls.env["pos.config"].create(
            {
                "name": f"TitikPOS Test Config {suffix}",
                "company_id": cls.company.id,
                "currency_id": cls.currency.id,
                "journal_id": cls.sale_journal.id,
                "payment_method_ids": [Command.set([cls.payment_method.id])],
            }
        )

        cls.pos_category = cls.env["pos.category"].create({"name": f"TitikPOS Test Category {suffix}"})
        cls.product = cls.env["product.product"].create(
            {
                "name": f"TitikPOS Test Coffee {secrets.token_hex(3)}",
                "list_price": 10000.0,
                "type": "consu",
                "sale_ok": True,
                "available_in_pos": True,
                "taxes_id": [Command.clear()],
                "pos_categ_ids": [Command.set([cls.pos_category.id])],
            }
        )

    def setUp(self):
        super().setUp()
        self.pos_config.invalidate_recordset()
        self.pos_config.open_session_if_not_opened()
        session = self.pos_config.current_session_id
        if session.state == "opening_control":
            session.set_opening_control(0, "TitikPOS test")

        self.pairing_code = secrets.token_hex(4).upper()
        self.device = self.env["pos.sync.device"].create(
            {
                "name": f"TitikPOS Test Device {self.pairing_code}",
                "user_id": self.user.id,
                "pos_config_id": self.pos_config.id,
                "pairing_code": self.pairing_code,
            }
        )

    def _pair(self):
        response = self.url_open(
            "/api/v1/auth/pair",
            json={"pairing_code": self.pairing_code, "device_info": {"source": "test"}},
        )
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertTrue(payload["device_token"])
        self.assertTrue(payload["device_uuid"])
        return payload

    def _headers(self, token):
        return {"Authorization": f"Bearer {token}"}

    def _get(self, path, token, params=None):
        response = self.url_open(path, headers=self._headers(token), params=params)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_health(self):
        response = self.url_open("/api/v1/health")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["service"], "pos_sync_api")

    def test_pair_config_and_single_use(self):
        pair = self._pair()
        config = self._get("/api/v1/config", pair["device_token"])
        self.assertEqual(config["outlet"]["id"], self.pos_config.id)
        self.assertEqual(config["currency"]["name"], self.currency.name)
        self.assertIn(self.payment_method.id, [item["id"] for item in config["payment_methods"]])
        self.assertIn("permissions", config)
        self.assertTrue(config["permissions"]["can_close_shift"])
        self.assertTrue(config["permissions"]["can_refund"])
        self.assertTrue(config["permissions"]["can_settings"])
        self.assertTrue(config["permissions"]["can_manage_cash"])
        self.assertTrue(config["permissions"]["can_approve_discount"])

        response = self.url_open("/api/v1/auth/pair", json={"pairing_code": self.pairing_code})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"]["code"], "INVALID_PAIRING_CODE")

    def test_config_includes_active_coupons(self):
        coupon = self.env["pos.sync.coupon"].create(
            {
                "code": f"promo{secrets.token_hex(2)}",
                "name": "Diskon 10%",
                "discount_type": "percent",
                "discount_value": 10.0,
                "min_subtotal": 50000.0,
                "company_id": self.company.id,
            }
        )
        expired = self.env["pos.sync.coupon"].create(
            {
                "code": f"old{secrets.token_hex(2)}",
                "name": "Expired",
                "discount_type": "amount",
                "discount_value": 5000.0,
                "valid_until": "2020-01-01",
                "company_id": self.company.id,
            }
        )
        pair = self._pair()
        config = self._get("/api/v1/config", pair["device_token"])
        coupons = {item["id"]: item for item in config["coupons"]}
        self.assertIn(coupon.id, coupons)
        self.assertNotIn(expired.id, coupons)
        self.assertEqual(coupons[coupon.id]["discount_type"], "percent")
        self.assertEqual(coupons[coupon.id]["discount_value"], 10.0)
        self.assertEqual(
            coupons[coupon.id]["min_subtotal"],
            int(round(50000.0 * 10**self.currency.decimal_places)),
        )

    def test_pairing_writes_audit_log(self):
        self._pair()
        success = self.env["pos.sync.audit"].search(
            [("event", "=", "paired"), ("device_id", "=", self.device.id)], limit=1
        )
        self.assertTrue(success)
        self.assertEqual(success.pos_config_id, self.pos_config)
        self.assertEqual(success.user_id, self.user)

        response = self.url_open("/api/v1/auth/pair", json={"pairing_code": "NOPE"})
        self.assertEqual(response.status_code, 404)
        failed = self.env["pos.sync.audit"].search([("event", "=", "pair_failed")], order="id desc", limit=1)
        self.assertEqual(failed.detail, "INVALID_PAIRING_CODE")
        self.assertFalse(failed.device_id)

    def test_device_user_sees_only_own_device_and_config(self):
        suffix = secrets.token_hex(3).upper()
        cashier_group = self.env.ref("point_of_sale.group_pos_user")
        cashier = self.env["res.users"].create(
            {
                "name": f"TitikPOS Cashier {suffix}",
                "login": f"titikpos_{suffix}",
                "company_id": self.company.id,
                "company_ids": [Command.set([self.company.id])],
                "group_ids": [Command.set([cashier_group.id])],
            }
        )
        own_config = self.pos_config.copy(
            {
                "name": f"TitikPOS Own Config {suffix}",
                "sync_device_id": False,
                "sync_lease_until": False,
            }
        )
        other_config = self.pos_config.copy(
            {
                "name": f"TitikPOS Other Config {suffix}",
                "sync_device_id": False,
                "sync_lease_until": False,
            }
        )
        own_device = self.env["pos.sync.device"].create(
            {
                "name": f"TitikPOS Own {suffix}",
                "user_id": cashier.id,
                "pos_config_id": own_config.id,
            }
        )
        other_user = self.user
        other_device = self.env["pos.sync.device"].create(
            {
                "name": f"TitikPOS Other {suffix}",
                "user_id": other_user.id,
                "pos_config_id": other_config.id,
            }
        )
        self.assertTrue(self.user.titikpos_is_pos_manager)
        self.assertFalse(cashier.titikpos_is_pos_manager)
        visible_devices = (
            self.env["pos.sync.device"].with_user(cashier).search([("id", "in", [own_device.id, other_device.id])])
        )
        self.assertEqual(visible_devices, own_device)
        visible_configs = (
            self.env["pos.config"].with_user(cashier).search([("id", "in", [own_config.id, other_config.id])])
        )
        self.assertEqual(visible_configs, own_config)
        manager_devices = self.env["pos.sync.device"].search([("id", "in", [own_device.id, other_device.id])])
        self.assertEqual(len(manager_devices), 2)

        paired = self.url_open(
            "/api/v1/auth/pair",
            json={"pairing_code": own_device.pairing_code},
        )
        self.assertEqual(paired.status_code, 200, paired.text)
        cashier_token = paired.json()["device_token"]
        cashier_config = self._get("/api/v1/config", cashier_token)
        self.assertFalse(cashier_config["permissions"]["can_close_shift"])
        self.assertFalse(cashier_config["permissions"]["can_refund"])
        self.assertFalse(cashier_config["permissions"]["can_settings"])
        self.assertFalse(cashier_config["permissions"]["can_manage_cash"])
        self.assertFalse(cashier_config["permissions"]["can_approve_discount"])
        close = self.url_open(
            "/api/v1/sync/shifts/close",
            json={"counted_cash": 0},
            headers=self._headers(cashier_token),
        )
        self.assertEqual(close.status_code, 403)
        refund = self.url_open(
            "/api/v1/sync/returns",
            json={"returns": []},
            headers=self._headers(cashier_token),
        )
        self.assertEqual(refund.status_code, 403)
        cash = self.url_open(
            "/api/v1/sync/shifts/cash",
            json={"type": "in", "amount": 1000},
            headers=self._headers(cashier_token),
        )
        self.assertEqual(cash.status_code, 403)
        history = self.url_open(
            "/api/v1/sync/shifts/history",
            headers=self._headers(cashier_token),
        )
        self.assertEqual(history.status_code, 403)

    def test_config_requires_token(self):
        response = self.url_open("/api/v1/config")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["error"]["code"], "UNAUTHORIZED")

    def test_second_device_same_config_is_rejected(self):
        with self.assertRaises(ValidationError):
            self.env["pos.sync.device"].create(
                {
                    "name": "TitikPOS Duplicate Device",
                    "user_id": self.user.id,
                    "pos_config_id": self.pos_config.id,
                    "pairing_code": secrets.token_hex(4).upper(),
                }
            )

    def test_device_monitoring_actions(self):
        self._pair()
        self.device.invalidate_recordset()
        self.assertFalse(self.device.pairing_code)
        action = self.device.action_generate_pairing_code()
        self.assertEqual(action["params"]["next"]["tag"], "reload")
        self.device.invalidate_recordset()
        self.assertTrue(self.device.pairing_code)
        action = self.device.action_unpair()
        self.assertEqual(action["params"]["next"]["tag"], "reload")
        self.device.invalidate_recordset()
        self.assertFalse(self.device.token_hash)
        self.assertFalse(self.device.paired_at)

    def test_heartbeat_and_lease_guard(self):
        pair = self._pair()
        self.pos_config.invalidate_recordset()
        lease_before = self.pos_config.sync_lease_until
        self.assertTrue(lease_before)

        with self.assertRaises(UserError):
            self.pos_config.open_session_if_not_opened()
        self.pos_config.with_context(titikpos_api=True).open_session_if_not_opened()

        response = self.url_open(
            "/api/v1/sync/heartbeat",
            method="POST",
            headers=self._headers(pair["device_token"]),
        )
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertTrue(payload["lease_until"])

        self.pos_config.invalidate_recordset()
        self.assertGreaterEqual(self.pos_config.sync_lease_until, lease_before)

    def test_catalog_pagination_and_delta(self):
        pair = self._pair()
        token = pair["device_token"]
        cursor = None
        seen = []
        last_cursor = None
        first_cursor = None
        pages = 0

        while True:
            params = {"limit": 2}
            if cursor:
                params["since"] = cursor
            page = self._get("/api/v1/catalog/products", token, params=params)
            seen.extend(item["id"] for item in page["items"])
            last_cursor = page["next_cursor"]
            if first_cursor is None:
                first_cursor = last_cursor
            pages += 1
            self.assertLess(pages, 100)
            if not page["has_more"]:
                break
            self.assertTrue(last_cursor)
            self.assertNotEqual(last_cursor, cursor)
            cursor = last_cursor

        self.assertIn(self.product.id, seen)
        self.assertEqual(len(seen), len(set(seen)))
        self.assertTrue(first_cursor)

        self.product.write(
            {
                "list_price": 12500.0,
                "image_1920": (
                    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
                ),
            }
        )
        self.env.flush_all()
        # Odoo 20 stamps write_date from the transaction clock, which does not
        # advance inside a test transaction. Move both timestamps as a later
        # write transaction would so the delta cursor sees this update.
        newer = datetime.now(UTC).replace(tzinfo=None, microsecond=0) + timedelta(seconds=1)
        self.env.cr.execute(
            "UPDATE product_product SET write_date = %s WHERE id = %s",
            (newer, self.product.id),
        )
        self.env.cr.execute(
            "UPDATE product_template SET write_date = %s WHERE id = %s",
            (newer, self.product.product_tmpl_id.id),
        )
        self.env.invalidate_all()
        delta = self._get(
            "/api/v1/catalog/products",
            token,
            params={"since": first_cursor, "limit": 500},
        )
        changed = [item for item in delta["items"] if item["id"] == self.product.id]
        self.assertEqual(
            len(changed),
            1,
            f"first_cursor={first_cursor!r} delta={delta!r} product={self.product.id}",
        )
        self.assertIn("taxes", changed[0])
        self.assertEqual(changed[0]["category_ids"], [self.pos_category.id])
        self.assertEqual(changed[0]["category_names"], [self.pos_category.name])
        self.assertTrue(changed[0]["image"].startswith("data:image/"))
        self.assertIn("base64,", changed[0]["image"])
        expected_price = int(round(12500.0 * 10**self.currency.decimal_places))
        self.assertEqual(changed[0]["price"], expected_price)

    def test_customers_endpoint_search_and_auth(self):
        response = self.url_open("/api/v1/customers")
        self.assertEqual(response.status_code, 401)

        pair = self._pair()
        suffix = secrets.token_hex(3).upper()
        customer = self.env["res.partner"].create(
            {"name": f"TitikPOS Customer {suffix}", "customer_rank": 1, "phone": "0812345678"}
        )
        other = self.env["res.partner"].create({"name": f"TitikPOS Other {secrets.token_hex(3)}", "customer_rank": 1})
        page = self._get("/api/v1/customers", pair["device_token"], params={"q": suffix, "limit": 10})
        ids = [item["id"] for item in page["items"]]
        self.assertIn(customer.id, ids)
        self.assertNotIn(other.id, ids)
        self.assertEqual(
            next(item for item in page["items"] if item["id"] == customer.id)["phone"],
            "0812345678",
        )

    def test_create_customer(self):
        pair = self._pair()
        token = pair["device_token"]
        suffix = secrets.token_hex(3).upper()
        response = self.url_open(
            "/api/v1/customers",
            json={
                "name": f"TitikPOS New {suffix}",
                "phone": "0812000000",
                "email": "new@example.test",
            },
            headers=self._headers(token),
        )
        self.assertEqual(response.status_code, 201, response.text)
        payload = response.json()
        self.assertEqual(payload["name"], f"TitikPOS New {suffix}")
        self.assertEqual(payload["phone"], "0812000000")
        partner = self.env["res.partner"].browse(payload["id"])
        self.assertEqual(partner.company_id, self.company)
        self.assertEqual(partner.customer_rank, 1)

        invalid = self.url_open(
            "/api/v1/customers",
            json={"name": "   "},
            headers=self._headers(token),
        )
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.json()["error"]["code"], "VALIDATION")

    def test_catalog_invalid_limit(self):
        pair = self._pair()
        response = self.url_open(
            "/api/v1/catalog/products",
            headers=self._headers(pair["device_token"]),
            params={"limit": "not-a-number"},
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"]["code"], "VALIDATION")

    def test_sync_order_is_idempotent(self):
        pair = self._pair()
        token = pair["device_token"]
        customer = self.env["res.partner"].create(
            {"name": f"TitikPOS Customer {secrets.token_hex(3)}", "customer_rank": 1}
        )
        order_uuid = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "customer_id": customer.id,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": amount,
                            "method": "cash",
                        }
                    ],
                    "totals": {"total": amount, "tax": 0},
                }
            ]
        }

        first = self.url_open("/api/v1/sync/orders", json=payload, headers=self._headers(token))
        self.assertEqual(first.status_code, 200, first.text)
        first_result = first.json()["results"][0]
        self.assertEqual(first_result["status"], "accepted")
        self.assertTrue(first_result["server_name"])
        self.assertNotEqual(first_result["server_name"], "/")
        self.assertTrue(first_result["server_reference"])
        saved = self.env["pos.order"].browse(first_result["server_order_id"])
        self.assertEqual(saved.partner_id, customer)

        second = self.url_open("/api/v1/sync/orders", json=payload, headers=self._headers(token))
        self.assertEqual(second.status_code, 200, second.text)
        second_result = second.json()["results"][0]
        self.assertEqual(second_result["status"], "duplicate")
        self.assertEqual(second_result["server_order_id"], first_result["server_order_id"])
        self.assertEqual(
            self.env["pos.order"].search_count([("uuid", "=", order_uuid)]),
            1,
        )

    def test_sync_return_creates_refund_order(self):
        pair = self._pair()
        token = pair["device_token"]
        order_uuid = str(uuid.uuid4())
        return_id = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": amount,
                            "method": "cash",
                        }
                    ],
                    "totals": {"total": amount, "tax": 0},
                }
            ]
        }
        created = self.url_open("/api/v1/sync/orders", json=payload, headers=self._headers(token))
        self.assertEqual(created.status_code, 200, created.text)

        refund_payload = {"returns": [{"id": return_id, "order_uuid": order_uuid, "reason": "Wrong item"}]}
        refund = self.url_open("/api/v1/sync/returns", json=refund_payload, headers=self._headers(token))
        self.assertEqual(refund.status_code, 200, refund.text)
        result = refund.json()["results"][0]
        self.assertEqual(result["status"], "accepted")
        refund_order = self.env["pos.order"].browse(result["server_order_id"])
        self.assertTrue(refund_order.exists())
        self.assertTrue(refund_order.is_refund)
        self.assertEqual(refund_order.titikpos_return_id, return_id)
        self.assertLess(refund_order.amount_total, 0)

        duplicate = self.url_open("/api/v1/sync/returns", json=refund_payload, headers=self._headers(token))
        self.assertEqual(duplicate.json()["results"][0]["status"], "duplicate")

    def test_sync_return_refunds_selected_lines_only(self):
        pair = self._pair()
        token = pair["device_token"]
        order_uuid = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount // 2,
                            "tax_ids": [],
                        },
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount // 2,
                            "tax_ids": [],
                        },
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": amount,
                            "method": "cash",
                        }
                    ],
                    "totals": {"total": amount, "tax": 0},
                }
            ]
        }
        created = self.url_open("/api/v1/sync/orders", json=payload, headers=self._headers(token))
        self.assertEqual(created.status_code, 200, created.text)
        line_ids = created.json()["results"][0]["line_ids"]
        self.assertEqual(len(line_ids), 2)

        refund_payload = {
            "returns": [
                {
                    "id": str(uuid.uuid4()),
                    "order_uuid": order_uuid,
                    "line_ids": [line_ids[0]],
                }
            ]
        }
        refund = self.url_open("/api/v1/sync/returns", json=refund_payload, headers=self._headers(token))
        self.assertEqual(refund.status_code, 200, refund.text)
        result = refund.json()["results"][0]
        self.assertEqual(result["status"], "accepted")
        refund_order = self.env["pos.order"].browse(result["server_order_id"])
        self.assertEqual(len(refund_order.lines), 1)
        self.assertEqual(refund_order.lines.refunded_orderline_id.id, line_ids[0])
        self.assertLess(result["amount_total"], 0)
        self.assertGreater(result["amount_total"], -amount)

    def test_split_payment_order_is_accepted(self):
        pair = self._pair()
        order_uuid = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        first = int(amount * 0.4)
        second = amount - first
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": first,
                            "method": "cash",
                        },
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": second,
                            "method": "cash",
                        },
                    ],
                    "totals": {"total": amount, "tax": 0},
                }
            ]
        }

        response = self.url_open(
            "/api/v1/sync/orders",
            json=payload,
            headers=self._headers(pair["device_token"]),
        )
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "accepted")
        saved = self.env["pos.order"].search([("uuid", "=", order_uuid)], limit=1)
        self.assertTrue(saved)
        self.assertEqual(len(saved.payment_ids), 2)
        self.assertNotEqual(saved.name, "/")

    def test_discounted_order_is_accepted(self):
        pair = self._pair()
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        discounted = int(round(9000.0 * 10**self.currency.decimal_places))
        payload = {
            "orders": [
                {
                    "id": str(uuid.uuid4()),
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                            "discount": 10,
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": discounted,
                            "method": "cash",
                        }
                    ],
                    "totals": {
                        "subtotal": discounted,
                        "discount": amount - discounted,
                        "tax": 0,
                        "total": discounted,
                    },
                    "note": "Less sugar",
                    "order_discount": {
                        "type": "percent",
                        "value": 10,
                        "reason": "promo",
                    },
                }
            ]
        }

        response = self.url_open(
            "/api/v1/sync/orders",
            json=payload,
            headers=self._headers(pair["device_token"]),
        )
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "accepted")
        saved = self.env["pos.order"].search([("uuid", "=", payload["orders"][0]["id"])], limit=1)
        self.assertEqual(saved.amount_total, 9000.0)
        self.assertIn("TitikPOS order discount: 10% (promo)", saved.internal_note)
        self.assertEqual(saved.lines[0].discount, 10.0)
        self.assertEqual(saved.general_customer_note, "Less sugar")

    def test_coupon_redemption_is_idempotent_and_limited(self):
        pair = self._pair()
        token = pair["device_token"]
        suffix = secrets.token_hex(3).upper()
        coupon = self.env["pos.sync.coupon"].create(
            {
                "code": f"COUPON{suffix}",
                "name": "Coupon Test",
                "discount_type": "percent",
                "discount_value": 10.0,
                "usage_limit": 1,
                "company_id": self.company.id,
            }
        )
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        discounted = int(round(9000.0 * 10**self.currency.decimal_places))

        def payload(order_uuid):
            return {
                "orders": [
                    {
                        "id": order_uuid,
                        "lines": [
                            {
                                "product_id": self.product.id,
                                "qty": 1,
                                "unit_price": amount,
                                "tax_ids": [],
                                "discount": 10,
                            }
                        ],
                        "payments": [
                            {
                                "payment_method_id": self.payment_method.id,
                                "amount": discounted,
                                "method": "cash",
                            }
                        ],
                        "totals": {
                            "subtotal": discounted,
                            "discount": amount - discounted,
                            "tax": 0,
                            "total": discounted,
                        },
                        "order_discount": {
                            "type": "percent",
                            "value": 10,
                            "reason": f"coupon:{coupon.code}",
                            "coupon_code": coupon.code,
                        },
                    }
                ]
            }

        first_uuid = str(uuid.uuid4())
        first = self.url_open(
            "/api/v1/sync/orders",
            json=payload(first_uuid),
            headers=self._headers(token),
        )
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(first.json()["results"][0]["status"], "accepted")
        self.assertEqual(coupon.used_count, 1)

        duplicate = self.url_open(
            "/api/v1/sync/orders",
            json=payload(first_uuid),
            headers=self._headers(token),
        )
        self.assertEqual(duplicate.json()["results"][0]["status"], "duplicate")
        self.assertEqual(coupon.used_count, 1)

        second = self.url_open(
            "/api/v1/sync/orders",
            json=payload(str(uuid.uuid4())),
            headers=self._headers(token),
        )
        self.assertEqual(second.json()["results"][0]["status"], "rejected")
        self.assertEqual(second.json()["results"][0]["code"], "COUPON_USED")

    def test_order_discount_approval_guard(self):
        from odoo.addons.pos_sync_api.services.order_service import (
            _assert_order_discount_allowed,
            _order_discount_percent,
        )

        order = {
            "lines": [{"unit_price": 1000000, "qty": 1}],
            "order_discount": {"type": "percent", "value": 25},
        }
        self.assertAlmostEqual(_order_discount_percent(order, self.currency), 25.0)
        cashier = SimpleNamespace(
            user_id=SimpleNamespace(titikpos_is_pos_manager=False),
        )
        manager = SimpleNamespace(
            user_id=SimpleNamespace(titikpos_is_pos_manager=True),
        )
        with self.assertRaises(ValueError):
            _assert_order_discount_allowed(cashier, order, self.currency)
        _assert_order_discount_allowed(manager, order, self.currency)

        amount_order = {
            "lines": [{"unit_price": 1000000, "qty": 1}],
            "order_discount": {"type": "amount", "value": 250000},
        }
        self.assertAlmostEqual(_order_discount_percent(amount_order, self.currency), 25.0)

        coupon_order = {
            "lines": [{"unit_price": 1000000, "qty": 1}],
            "order_discount": {
                "type": "percent",
                "value": 25,
                "reason": "coupon:PROMO25",
            },
        }
        _assert_order_discount_allowed(cashier, coupon_order, self.currency)

    def test_order_total_mismatch_is_rejected_without_creating_order(self):
        pair = self._pair()
        order_uuid = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        wrong_total = amount - 100
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": wrong_total,
                            "method": "cash",
                        }
                    ],
                    "totals": {"total": wrong_total, "tax": 0},
                }
            ]
        }

        response = self.url_open(
            "/api/v1/sync/orders",
            json=payload,
            headers=self._headers(pair["device_token"]),
        )
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()["results"][0]
        self.assertEqual(result["status"], "rejected")
        self.assertEqual(result["code"], "PRICE_MISMATCH")
        self.assertIn("total mismatch", result["message"])
        self.assertEqual(
            self.env["pos.order"].search_count([("uuid", "=", order_uuid)]),
            0,
        )

    def test_cash_movement(self):
        pair = self._pair()
        token = pair["device_token"]
        response = self.url_open(
            "/api/v1/sync/shifts/cash",
            json={"type": "in", "amount": 50000, "reason": "tambah modal"},
            headers=self._headers(token),
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["status"], "ok")
        self.assertEqual(response.json()["type"], "in")
        self.assertEqual(response.json()["amount"], 50000)
        status = self._get("/api/v1/sync/shifts/status", token)
        self.assertEqual(status["closing"]["cash"]["moves_total"], 50000)
        self.assertEqual(status["closing"]["cash"]["suggested"], 50000)

        out = self.url_open(
            "/api/v1/sync/shifts/cash",
            json={"type": "out", "amount": 20000, "reason": "setor kas"},
            headers=self._headers(token),
        )
        self.assertEqual(out.status_code, 200, out.text)
        status = self._get("/api/v1/sync/shifts/status", token)
        self.assertEqual(status["closing"]["cash"]["moves_total"], 30000)
        self.assertEqual(status["closing"]["cash"]["suggested"], 30000)

    def test_shift_open_close(self):
        pair = self._pair()
        token = pair["device_token"]
        session_uuid = str(uuid.uuid4())

        status = self._get("/api/v1/sync/shifts/status", token)
        self.assertEqual(status["status"], "open")
        self.assertEqual(status["session"]["config_id"], self.pos_config.id)

        opened = self.url_open(
            "/api/v1/sync/shifts/open",
            json={"opening_balance": 0, "session_uuid": session_uuid},
            headers=self._headers(token),
        )
        self.assertEqual(opened.status_code, 200, opened.text)
        self.assertIn(opened.json()["status"], ("opened", "already_open"))

        closed = self.url_open(
            "/api/v1/sync/shifts/close",
            json={"counted_cash": 0, "payment_methods": [], "session_uuid": session_uuid},
            headers=self._headers(token),
        )
        self.assertEqual(closed.status_code, 200, closed.text)
        self.assertEqual(closed.json()["status"], "closed")
        closed_session_id = closed.json()["session"]["id"]
        self.pos_config.invalidate_recordset()
        self.assertFalse(self.pos_config.sync_lease_until)

        history = self._get("/api/v1/sync/shifts/history", token, params={"limit": 5})
        closed_item = next(item for item in history["items"] if item["id"] == closed_session_id)
        self.assertEqual(closed_item["state"], "closed")
        self.assertEqual(closed_item["closing_balance"], 0)
        self.assertEqual(closed_item["closing_difference"], 0)

        status = self._get("/api/v1/sync/shifts/status", token)
        self.assertEqual(status["status"], "closed")
        self.assertIsNone(status["session"])

        reopened = self.url_open(
            "/api/v1/sync/shifts/open",
            json={"opening_balance": 0, "session_uuid": str(uuid.uuid4())},
            headers=self._headers(token),
        )
        self.assertEqual(reopened.status_code, 200, reopened.text)
        self.assertEqual(reopened.json()["status"], "opened")

    def test_shift_history_lists_device_sessions(self):
        pair = self._pair()
        history = self._get(
            "/api/v1/sync/shifts/history",
            pair["device_token"],
            params={"limit": 5},
        )
        self.assertTrue(history["items"])
        current = self.pos_config.current_session_id
        item = next(entry for entry in history["items"] if entry["id"] == current.id)
        self.assertEqual(item["name"], current.name)
        self.assertEqual(item["state"], current.state)
        self.assertTrue(item["start_at"])
        self.assertIsNone(item["closing_balance"])
        self.assertIsNone(item["closing_difference"])
        self.assertIsInstance(item["opening_balance"], int)
        self.assertIsInstance(item["sales"], int)
        self.assertIsInstance(item["order_count"], int)

    def test_shift_status_suggests_cash_closing(self):
        pair = self._pair()
        token = pair["device_token"]
        order_uuid = str(uuid.uuid4())
        amount = int(round(10000.0 * 10**self.currency.decimal_places))
        payload = {
            "orders": [
                {
                    "id": order_uuid,
                    "lines": [
                        {
                            "product_id": self.product.id,
                            "qty": 1,
                            "unit_price": amount,
                            "tax_ids": [],
                        }
                    ],
                    "payments": [
                        {
                            "payment_method_id": self.payment_method.id,
                            "amount": amount,
                            "method": "cash",
                        }
                    ],
                    "totals": {"total": amount, "tax": 0},
                }
            ]
        }
        response = self.url_open(
            "/api/v1/sync/orders",
            json=payload,
            headers=self._headers(token),
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["results"][0]["status"], "accepted")

        status = self._get("/api/v1/sync/shifts/status", token)
        self.assertEqual(status["status"], "open")
        self.assertEqual(status["session"]["cash_sales"], amount)
        self.assertEqual(status["session"]["suggested_cash"], amount)
        self.assertEqual(
            status["session"]["suggested_cash"],
            status["session"]["opening_balance"] + status["session"]["cash_sales"],
        )
