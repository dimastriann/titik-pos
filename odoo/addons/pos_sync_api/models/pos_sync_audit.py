from odoo import api, fields, models


class PosSyncAudit(models.Model):
    _name = "pos.sync.audit"
    _description = "TitikPOS Sync Audit"
    _order = "create_date desc, id desc"

    event = fields.Selection(
        [
            ("code_generated", "Pairing code generated"),
            ("paired", "Device paired"),
            ("pair_failed", "Pairing failed"),
            ("unpaired", "Device unpaired"),
        ],
        required=True,
        index=True,
    )
    device_id = fields.Many2one("pos.sync.device", string="Device", ondelete="set null")
    pos_config_id = fields.Many2one("pos.config", string="Point of Sale", ondelete="set null")
    user_id = fields.Many2one("res.users", string="User", ondelete="set null")
    detail = fields.Text()

    @api.model
    def log(self, event, device=None, detail=None):
        vals = {"event": event}
        if device:
            vals.update(
                {
                    "device_id": device.id,
                    "pos_config_id": device.pos_config_id.id,
                    "user_id": device.user_id.id,
                }
            )
        if detail:
            vals["detail"] = str(detail)
        return self.create(vals)
