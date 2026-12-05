from odoo import _, fields, models
from odoo.exceptions import UserError


class PosConfig(models.Model):
    _inherit = "pos.config"

    sync_device_id = fields.Many2one(
        "pos.sync.device",
        string="TitikPOS Device",
        copy=False,
        index=True,
        ondelete="set null",
    )
    sync_lease_until = fields.Datetime(string="TitikPOS Lease Until", copy=False)
    titikpos_device_ids = fields.One2many("pos.sync.device", "pos_config_id", string="TitikPOS Devices")

    def _check_titikpos_lease(self):
        self.ensure_one()
        if self.env.context.get("titikpos_api"):
            return
        if self.sync_lease_until and self.sync_lease_until > fields.Datetime.now():
            raise UserError(
                _("POS ini sedang dipakai oleh TitikPOS. Tutup shift di perangkat tersebut atau tunggu lease berakhir.")
            )

    def open_session_if_not_opened(self):
        self._check_titikpos_lease()
        return super().open_session_if_not_opened()

    def open_ui(self):
        self._check_titikpos_lease()
        return super().open_ui()

    def _open_session(self, session_id):
        self._check_titikpos_lease()
        return super()._open_session(session_id)
