import { useMemo, useState } from "react";

import type { Coupon, Currency } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type CouponDialogProps = {
  coupons: Coupon[];
  currency: Currency;
  subtotal: number;
  currentCode?: string | null;
  onApply: (coupon: Coupon) => void;
  onRemove: () => void;
  onClose: () => void;
};

function couponValue(coupon: Coupon, currency: Currency): string {
  return coupon.discount_type === "percent"
    ? `${coupon.discount_value}%`
    : formatMoney(coupon.discount_value, currency);
}

export function CouponDialog({
  coupons,
  currency,
  subtotal,
  currentCode = null,
  onApply,
  onRemove,
  onClose,
}: CouponDialogProps) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(
    coupons.find((coupon) => coupon.code === currentCode)?.id ?? null,
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return coupons;
    }
    return coupons.filter((coupon) =>
      [coupon.code, coupon.name].some((value) => value.toLowerCase().includes(needle)),
    );
  }, [coupons, query]);
  const selected = coupons.find((coupon) => coupon.id === selectedId) ?? null;
  const isAvailable = (coupon: Coupon) =>
    coupon.usage_limit === 0 || coupon.used_count < coupon.usage_limit;
  const meetsMinimum = Boolean(selected && subtotal >= selected.min_subtotal);
  const canUse = Boolean(selected && meetsMinimum && isAvailable(selected));

  return (
    <div className="modal-backdrop">
      <div className="modal coupon-dialog" role="dialog" aria-label={strings.pos.couponTitle}>
        <div className="modal-head">
          <div>
            <h2>{strings.pos.couponTitle}</h2>
            <small>{strings.pos.couponHint}</small>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={strings.pos.closeDialog}
            onClick={onClose}
          >
            X
          </button>
        </div>

        <div className="coupon-body">
          <div className="cust-search">
            <span aria-hidden="true">{"\u2315"}</span>
            <input
              aria-label={strings.pos.couponSearch}
              placeholder={`${strings.pos.couponSearch}...`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          {coupons.length === 0 ? (
            <p className="customer-empty">{strings.pos.couponEmpty}</p>
          ) : filtered.length === 0 ? (
            <p className="customer-empty">{strings.pos.couponNoResults}</p>
          ) : (
            <div className="coupon-list">
              {filtered.map((coupon) => {
                const available = isAvailable(coupon);
                const eligible = available && subtotal >= coupon.min_subtotal;
                return (
                  <button
                    key={coupon.id}
                    type="button"
                    className={`coupon-choice ${selectedId === coupon.id ? "active" : ""}`}
                    onClick={() => setSelectedId(coupon.id)}
                  >
                    <span className="coupon-code">{coupon.code}</span>
                    <span className="coupon-choice-text">
                      <b>{coupon.name}</b>
                      <small>
                        {couponValue(coupon, currency)}
                        {coupon.min_subtotal > 0
                          ? ` · ${strings.pos.couponMin(
                              formatMoney(coupon.min_subtotal, currency),
                            )}`
                          : ""}
                      </small>
                    </span>
                    <span className={`coupon-eligibility ${eligible ? "ok" : "danger"}`}>
                      {!available
                        ? strings.pos.couponStatusUsed
                        : eligible
                          ? strings.pos.couponStatusOk
                          : strings.pos.couponStatusMin}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {selected ? (
            <div className={`coupon-selected ${canUse ? "" : "invalid"}`}>
              <div>
                <b>{selected.name}</b>
                <small>
                  {couponValue(selected, currency)}
                  {selected.min_subtotal > 0
                    ? ` · ${strings.pos.couponMin(formatMoney(selected.min_subtotal, currency))}`
                    : ""}
                </small>
              </div>
              {!isAvailable(selected) ? (
                <p>{strings.pos.couponRequirementUsed}</p>
              ) : !meetsMinimum ? (
                <p>{strings.pos.couponRequirement(formatMoney(selected.min_subtotal, currency))}</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="modal-foot discount-foot">
          {currentCode ? (
            <button type="button" className="link-button danger" onClick={onRemove}>
              {strings.pos.couponRemove}
            </button>
          ) : null}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            {strings.pos.cancel}
          </button>
          <button
            type="button"
            className="checkout"
            disabled={!canUse}
            onClick={() => selected && canUse && onApply(selected)}
          >
            {strings.pos.couponApply}
          </button>
        </div>
      </div>
    </div>
  );
}
