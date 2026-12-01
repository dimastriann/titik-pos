import hashlib
import json
import secrets
from datetime import timedelta
from uuid import uuid4

from odoo import api, fields, models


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

    _sql_constraints = [
        ("device_uuid_uniq", "unique(device_uuid)", "Device UUID must be unique."),
    ]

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
        return {"device": device, "token": token}, None

    @api.model
    def authenticate(self, token):
        if not token:
            return None
        device = self.search(
            [("token_hash", "=", self._hash_token(token)), ("active", "=", True)],
            limit=1,
        )
        if device:
            device.write({"last_seen": fields.Datetime.now()})
        return device
