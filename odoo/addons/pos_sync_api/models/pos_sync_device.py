import hashlib
import json
import secrets
from datetime import timedelta
from uuid import uuid4

from odoo import _, api, fields, models
from odoo.exceptions import ValidationError

LEASE_MINUTES = 10


class ResUsers(models.Model):
    _inherit = "res.users"

    titikpos_is_pos_manager = fields.Boolean(
        string="TitikPOS POS Manager", compute="_compute_titikpos_is_pos_manager", store=True
    )

    @api.depends("all_group_ids")
    def _compute_titikpos_is_pos_manager(self):
        group = self.env.ref("point_of_sale.group_pos_manager", raise_if_not_found=False)
        for user in self:
            user.titikpos_is_pos_manager = bool(group and group in user.all_group_ids)


class PosSyncDevice(models.Model):
    _name = "pos.sync.device"
    _description = "TitikPOS Sync Device"
    _rec_name = "name"

    name = fields.Char(required=True)
    device_uuid = fields.Char(index=True, copy=False, readonly=True)
    pairing_code = fields.Char(index=True, copy=False)
    pairing_code_expires_at = fields.Datetime(copy=False)
    token_hash = fields.Char(index=True, copy=False, groups="base.group_system")
    user_id = fields.Many2one("res.users", required=True, ondelete="restrict")
    pos_config_id = fields.Many2one("pos.config", required=True, ondelete="restrict")
    company_id = fields.Many2one(related="pos_config_id.company_id", store=True)
    active = fields.Boolean(default=True)
    paired_at = fields.Datetime(copy=False, readonly=True)
    last_seen = fields.Datetime(copy=False, readonly=True)
    device_info = fields.Text()
    current_session_id = fields.Many2one(
        related="pos_config_id.current_session_id",
        string="Current Session",
        readonly=True,
    )
    lease_until = fields.Datetime(
        related="pos_config_id.sync_lease_until",
        string="Lease Until",
        readonly=True,
    )
    lease_active = fields.Boolean(compute="_compute_monitoring")
    is_online = fields.Boolean(compute="_compute_monitoring")
    device_status = fields.Selection(
        [
            ("unpaired", "Belum dipasangkan"),
            ("online", "Online"),
            ("locked", "Session aktif"),
            ("offline", "Offline"),
        ],
        compute="_compute_monitoring",
    )

    @api.depends("paired_at", "last_seen", "pos_config_id.sync_lease_until")
    def _compute_monitoring(self):
        now = fields.Datetime.now()
        online_after = now - timedelta(minutes=5)
        for device in self:
            device.is_online = bool(device.last_seen and device.last_seen >= online_after)
            device.lease_active = bool(
                device.pos_config_id.sync_lease_until and device.pos_config_id.sync_lease_until > now
            )
            if not device.paired_at:
                device.device_status = "unpaired"
            elif device.lease_active:
                device.device_status = "locked"
            elif device.is_online:
                device.device_status = "online"
            else:
                device.device_status = "offline"

    _sql_constraints = [
        ("device_uuid_uniq", "unique(device_uuid)", "Device UUID must be unique."),
    ]

    @api.constrains("pos_config_id", "active")
    def _check_active_device_per_config(self):
        for device in self:
            if not device.active or not device.pos_config_id:
                continue
            duplicate = self.search_count(
                [
                    ("pos_config_id", "=", device.pos_config_id.id),
                    ("active", "=", True),
                    ("id", "!=", device.id),
                ]
            )
            if duplicate:
                raise ValidationError(_("An active TitikPOS device is already linked to this Point of Sale."))

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if not vals.get("device_uuid"):
                vals["device_uuid"] = str(uuid4())
            if not vals.get("pairing_code"):
                vals["pairing_code"] = self._generate_pairing_code()
            if not vals.get("pairing_code_expires_at"):
                vals["pairing_code_expires_at"] = fields.Datetime.now() + timedelta(hours=1)
        return super().create(vals_list)

    @api.model
    def _generate_pairing_code(self):
        while True:
            code = secrets.token_hex(4).upper()
            if not self.search_count([("pairing_code", "=", code)]):
                return code

    @api.model
    def _hash_token(self, token):
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @api.model
    def pair(self, pairing_code, device_info=None):
        device = self.search(
            [("pairing_code", "=", pairing_code), ("active", "=", True)],
            limit=1,
        )
        if not device:
            return None, "INVALID_PAIRING_CODE"
        if device.pairing_code_expires_at and device.pairing_code_expires_at < fields.Datetime.now():
            return None, "PAIRING_CODE_EXPIRED"

        duplicate = self.search(
            [
                ("pos_config_id", "=", device.pos_config_id.id),
                ("active", "=", True),
                ("id", "!=", device.id),
            ],
            limit=1,
        )
        if duplicate:
            return None, "DEVICE_ALREADY_PAIRED"

        token = secrets.token_urlsafe(32)
        vals = {
            "token_hash": self._hash_token(token),
            "pairing_code": False,
            "pairing_code_expires_at": False,
            "paired_at": fields.Datetime.now(),
            "last_seen": fields.Datetime.now(),
        }
        if device_info is not None:
            vals["device_info"] = json.dumps(device_info) if isinstance(device_info, (dict, list)) else str(device_info)
        device.write(vals)
        device.touch_lease()
        self.env["pos.sync.audit"].log("paired", device=device)
        return {"device": device, "token": token}, None

    @api.model
    def authenticate(self, token, touch=True):
        if not token:
            return None
        device = self.search(
            [("token_hash", "=", self._hash_token(token)), ("active", "=", True)],
            limit=1,
        )
        if device and touch:
            now = fields.Datetime.now()
            if not device.last_seen or device.last_seen < now - timedelta(seconds=30):
                device.write({"last_seen": now})
                device.touch_lease()
        return device

    def touch_lease(self):
        self.ensure_one()
        self.pos_config_id.sudo().write(
            {
                "sync_device_id": self.id,
                "sync_lease_until": fields.Datetime.now() + timedelta(minutes=LEASE_MINUTES),
            }
        )

    def action_generate_pairing_code(self):
        self.ensure_one()
        code = secrets.token_hex(4).upper()
        self.sudo().write(
            {
                "pairing_code": code,
                "pairing_code_expires_at": fields.Datetime.now() + timedelta(hours=1),
                "token_hash": False,
                "paired_at": False,
            }
        )
        self.env["pos.sync.audit"].log("code_generated", device=self)
        return {
            "type": "ir.actions.client",
            "tag": "display_notification",
            "params": {
                "title": "Pairing code",
                "message": code,
                "sticky": True,
                "next": {"type": "ir.actions.client", "tag": "reload"},
            },
        }

    def action_unpair(self):
        self.ensure_one()
        self.sudo().write(
            {
                "pairing_code": False,
                "pairing_code_expires_at": False,
                "token_hash": False,
                "paired_at": False,
            }
        )
        self.pos_config_id.sudo().write({"sync_lease_until": False})
        self.env["pos.sync.audit"].log("unpaired", device=self)
        return {
            "type": "ir.actions.client",
            "tag": "display_notification",
            "params": {
                "title": "Device unpaired",
                "message": "Token perangkat dihapus; buat pairing code baru untuk menghubungkan ulang.",
                "sticky": False,
                "next": {"type": "ir.actions.client", "tag": "reload"},
            },
        }

    def action_open_pos_config(self):
        self.ensure_one()
        return {
            "type": "ir.actions.act_window",
            "name": "POS Config",
            "res_model": "pos.config",
            "res_id": self.pos_config_id.id,
            "view_mode": "form",
            "target": "current",
        }
