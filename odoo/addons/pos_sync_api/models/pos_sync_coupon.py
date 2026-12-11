from odoo import api, fields, models
from odoo.exceptions import ValidationError


class PosSyncCoupon(models.Model):
    _name = "pos.sync.coupon"
    _description = "TitikPOS Coupon"
    _rec_name = "code"
    _order = "code"

    code = fields.Char(required=True, index=True)
    name = fields.Char(required=True)
    discount_type = fields.Selection(
        [("percent", "Percent"), ("amount", "Fixed amount")],
        required=True,
        default="percent",
    )
    discount_value = fields.Float(
        required=True,
        default=0.0,
        help="Percentage for percent coupons, company-currency amount for fixed coupons.",
    )
    min_subtotal = fields.Monetary(currency_field="currency_id")
    currency_id = fields.Many2one(
        "res.currency",
        required=True,
        default=lambda self: self.env.company.currency_id,
    )
    company_id = fields.Many2one(
        "res.company",
        required=True,
        default=lambda self: self.env.company,
    )
    valid_from = fields.Date()
    valid_until = fields.Date()
    active = fields.Boolean(default=True)

    @api.constrains("code")
    def _check_code(self):
        for coupon in self:
            code = (coupon.code or "").strip()
            if not code:
                raise ValidationError("Coupon code is required.")
            duplicate = self.search_count([("code", "=ilike", code), ("id", "!=", coupon.id)])
            if duplicate:
                raise ValidationError("Coupon code must be unique.")

    @api.constrains("discount_type", "discount_value", "min_subtotal")
    def _check_values(self):
        for coupon in self:
            if coupon.discount_value <= 0:
                raise ValidationError("Coupon discount must be greater than zero.")
            if coupon.discount_type == "percent" and coupon.discount_value > 100:
                raise ValidationError("Coupon percentage cannot exceed 100.")
            if coupon.min_subtotal < 0:
                raise ValidationError("Minimum subtotal cannot be negative.")

    @api.onchange("discount_type")
    def _onchange_discount_type(self):
        self.currency_id = self.env.company.currency_id
