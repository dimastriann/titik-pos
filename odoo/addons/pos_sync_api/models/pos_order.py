from odoo import fields, models


class PosOrder(models.Model):
    _inherit = "pos.order"

    titikpos_return_id = fields.Char(index=True, copy=False, readonly=True)
