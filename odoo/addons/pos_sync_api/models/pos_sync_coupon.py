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
    usage_limit = fields.Integer(
        default=1,
        help="Maximum redemptions. Use 0 for unlimited.",
    )
    redemption_ids = fields.One2many(
        "pos.sync.coupon.redemption",
        "coupon_id",
        string="Redemptions",
    )
    used_count = fields.Integer(compute="_compute_used_count")
    remaining_uses = fields.Integer(compute="_compute_used_count")
    active = fields.Boolean(default=True)

    @api.depends("redemption_ids", "usage_limit")
    def _compute_used_count(self):
        for coupon in self:
            used = len(coupon.redemption_ids)
            coupon.used_count = used
            coupon.remaining_uses = max(coupon.usage_limit - used, 0) if coupon.usage_limit else 0

    @api.constrains("code")
    def _check_code(self):
        for coupon in self:
            code = (coupon.code or "").strip()
            if not code:
                raise ValidationError("Coupon code is required.")
            duplicate = self.search_count([("code", "=ilike", code), ("id", "!=", coupon.id)])
            if duplicate:
                raise ValidationError("Coupon code must be unique.")

    @api.constrains("discount_type", "discount_value", "min_subtotal", "usage_limit")
    def _check_values(self):
        for coupon in self:
            if coupon.discount_value <= 0:
                raise ValidationError("Coupon discount must be greater than zero.")
            if coupon.discount_type == "percent" and coupon.discount_value > 100:
                raise ValidationError("Coupon percentage cannot exceed 100.")
            if coupon.min_subtotal < 0:
                raise ValidationError("Minimum subtotal cannot be negative.")
            if coupon.usage_limit < 0:
                raise ValidationError("Usage limit cannot be negative.")

    @api.onchange("discount_type")
    def _onchange_discount_type(self):
        self.currency_id = self.env.company.currency_id


class PosSyncCouponRedemption(models.Model):
    _name = "pos.sync.coupon.redemption"
    _description = "TitikPOS Coupon Redemption"
    _order = "id desc"

    _unique_order = models.Constraint(
        "unique (order_uuid)",
        "A coupon redemption already exists for this order.",
    )

    coupon_id = fields.Many2one(
        "pos.sync.coupon",
        required=True,
        ondelete="cascade",
        index=True,
    )
    order_uuid = fields.Char(required=True, index=True)
    order_id = fields.Many2one("pos.order", ondelete="cascade", index=True)
    device_id = fields.Many2one("pos.sync.device", ondelete="set null")
    company_id = fields.Many2one(
        "res.company",
        required=True,
        default=lambda self: self.env.company,
    )
    discount_type = fields.Selection(
        [("percent", "Percent"), ("amount", "Fixed amount")],
        required=True,
    )
    discount_value = fields.Float(required=True)
    created_at = fields.Datetime(default=fields.Datetime.now, required=True)
