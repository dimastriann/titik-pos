import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";

import type { Customer } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

type CustomerCreateInput = {
  name: string;
  phone: string;
  email: string;
};

type CustomerDialogProps = {
  customers: Customer[];
  selectedId: number | null;
  onSelect: (customerId: number | null) => void;
  onClose: () => void;
  onCreate?: (input: CustomerCreateInput) => Promise<Customer>;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function CustomerDialog({
  customers,
  selectedId,
  onSelect,
  onClose,
  onCreate,
}: CustomerDialogProps) {
  const [query, setQuery] = useState("");
  const [draftId, setDraftId] = useState<number | null>(selectedId);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (creating) {
      nameRef.current?.focus({ preventScroll: true });
    }
  }, [creating]);

  useEffect(() => {
    if (dialogRef.current) {
      if (typeof dialogRef.current.scrollTo === "function") {
        dialogRef.current.scrollTo({ left: 0 });
      } else {
        dialogRef.current.scrollLeft = 0;
      }
    }
    searchRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F3") {
        event.preventDefault();
        searchRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return customers;
    }
    return customers.filter((customer) =>
      [customer.name, customer.phone, customer.email].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [customers, query]);

  const selected = customers.find((customer) => customer.id === draftId) ?? null;

  const submitCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onCreate || !newName.trim()) {
      return;
    }
    setSaving(true);
    setCreateError(null);
    try {
      const created = await onCreate({
        name: newName.trim(),
        phone: newPhone.trim(),
        email: newEmail.trim(),
      });
      onSelect(created.id);
      onClose();
    } catch (err) {
      setCreateError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div
        ref={dialogRef}
        className="modal customer-dialog"
        role="dialog"
        aria-label={strings.pos.customerTitle}
      >
        <div className="modal-head">
          <div>
            <h2>{strings.pos.customerDialogTitle}</h2>
            <small>{strings.pos.customerDialogHint}</small>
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

        <div className="customer-dialog-body">
          <div className="customer-list-pane">
            <div className="cust-search">
              <span aria-hidden="true">{"\u2315"}</span>
              <input
                ref={searchRef}
                aria-label={strings.pos.customerSearch}
                placeholder={`${strings.pos.customerSearch}...`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <span className="kbd">F3</span>
            </div>
            <div className="customer-choices">
              {filtered.length === 0 ? (
                <p className="customer-empty">{strings.pos.customerNoResults}</p>
              ) : (
                filtered.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    className={`customer-choice ${draftId === customer.id ? "active" : ""}`}
                    onClick={() => {
                      setDraftId(customer.id);
                      setCreating(false);
                    }}
                  >
                    <span className="avatar">{initials(customer.name)}</span>
                    <span className="customer-choice-text">
                      <b>{customer.name}</b>
                      <small>
                        {customer.phone ||
                          customer.email ||
                          `${strings.pos.customerIdLabel} #${customer.id}`}
                      </small>
                    </span>
                    <span className="customer-tier">{strings.pos.customerTitle}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="customer-detail-pane">
            {creating ? (
              <form className="customer-create-form" onSubmit={submitCreate}>
                <div className="dt">{strings.pos.customerCreateTitle}</div>
                <p className="muted">{strings.pos.customerCreateHint}</p>
                {createError ? (
                  <p className="error-box" role="alert">
                    {createError}
                  </p>
                ) : null}
                <label className="input-field">
                  <span>{strings.pos.customerName}</span>
                  <input
                    ref={nameRef}
                    required
                    value={newName}
                    onChange={(event) => setNewName(event.target.value)}
                    disabled={saving}
                  />
                </label>
                <label className="input-field">
                  <span>{strings.pos.customerPhone}</span>
                  <input
                    value={newPhone}
                    onChange={(event) => setNewPhone(event.target.value)}
                    disabled={saving}
                  />
                </label>
                <label className="input-field">
                  <span>{strings.pos.customerEmail}</span>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(event) => setNewEmail(event.target.value)}
                    disabled={saving}
                  />
                </label>
                <div className="customer-create-actions">
                  <button type="submit" className="checkout" disabled={saving}>
                    {saving ? strings.pos.customerCreating : strings.pos.customerCreateAction}
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setCreating(false)}
                    disabled={saving}
                  >
                    {strings.pos.cancel}
                  </button>
                </div>
              </form>
            ) : selected ? (
              <>
                <div className="member-card">
                  <div className="mc-top">
                    <span>{strings.pos.customerIdLabel}</span>
                    <span>#{selected.id}</span>
                  </div>
                  <span className="avatar large">{initials(selected.name)}</span>
                  <h3>{selected.name}</h3>
                  <small>{selected.phone || "-"}</small>
                  <small>{selected.email || "-"}</small>
                </div>
                <div className="customer-info-card">
                  <div className="dt">{strings.pos.customerDetails}</div>
                  <div className="customer-info-row">
                    <span>{strings.pos.customerPhone}</span>
                    <b>{selected.phone || "-"}</b>
                  </div>
                  <div className="customer-info-row">
                    <span>{strings.pos.customerEmail}</span>
                    <b>{selected.email || "-"}</b>
                  </div>
                  <div className="customer-info-row">
                    <span>{strings.pos.customerIdLabel}</span>
                    <b>#{selected.id}</b>
                  </div>
                </div>
              </>
            ) : (
              <div className="customer-empty">{strings.pos.customerNoSelection}</div>
            )}
          </div>
        </div>

        <div className="customer-dialog-foot">
          <button type="button" className="link-button" onClick={() => onSelect(null)}>
            {strings.pos.customerGeneral}
          </button>
          <button
            type="button"
            className="link-button"
            disabled={!onCreate}
            onClick={() => {
              setCreating(true);
              setDraftId(null);
              setCreateError(null);
            }}
          >
            + {strings.pos.customerNew}
          </button>
          <button
            type="button"
            className="checkout"
            disabled={draftId === null}
            onClick={() => onSelect(draftId)}
          >
            {strings.pos.customerUse}
          </button>
        </div>
      </div>
    </div>
  );
}
