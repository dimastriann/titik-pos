import { useEffect } from "react";

import { strings } from "../../lib/strings";

export type ActionMenuItem = {
  id: string;
  label: string;
  icon: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  onClick: () => void;
};

type ActionMenuProps = {
  actions: ActionMenuItem[];
  onClose: () => void;
};

export function ActionMenu({ actions, onClose }: ActionMenuProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop">
      <div className="action-menu" role="dialog" aria-label={strings.pos.actions}>
        <div className="action-menu-head">
          <div>
            <h2>{strings.pos.actions}</h2>
            <small>{strings.pos.actionsHint}</small>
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
        <div className="action-grid">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-action={action.id}
              className={`action-card ${action.tone === "danger" ? "danger" : ""}`}
              disabled={action.disabled}
              onClick={() => {
                onClose();
                action.onClick();
              }}
            >
              <span className="action-icon">{action.icon}</span>
              <b>{action.label}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
