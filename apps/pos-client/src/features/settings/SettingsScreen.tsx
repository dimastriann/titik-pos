import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import {
  API_BASE_URL,
  closeCustomerDisplay,
  openCustomerDisplay,
  syncCatalog,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { getLocale, type Locale, setLocale } from "../../lib/i18n";
import { strings } from "../../lib/strings";
import { BackupSettings } from "./BackupSettings";
import { PrinterSettings } from "./PrinterSettings";

type Section = "general" | "devices" | "data" | "sync" | "security" | "about";

type SettingsScreenProps = {
  deviceUuid: string;
  onForgetDevice: () => void;
};

const sections: { id: Section; label: string }[] = [
  { id: "general", label: strings.pos.settingsGeneral },
  { id: "devices", label: strings.pos.settingsDevices },
  { id: "data", label: strings.pos.settingsData },
  { id: "sync", label: strings.pos.settingsSync },
  { id: "security", label: strings.pos.settingsSecurity },
  { id: "about", label: strings.pos.settingsAbout },
];

export function SettingsScreen({ deviceUuid, onForgetDevice }: SettingsScreenProps) {
  const [section, setSection] = useState<Section>("general");
  const syncMutation = useMutation({ mutationFn: syncCatalog });
  const [locale, setLocaleState] = useState<Locale>(() => getLocale());

  const changeLocale = (next: Locale) => {
    setLocaleState(next);
    setLocale(next);
  };

  return (
    <section className="orders-screen">
      <div className="review-head">
        <div>
          <p className="eyebrow">TitikPOS</p>
          <h1>{strings.pos.settingsTitle}</h1>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav">
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-button ${section === item.id ? "active" : ""}`}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="settings-panel">
          {section === "general" ? (
            <article className="card data-card">
              <div className="section-title">{strings.pos.settingsLanguage}</div>
              <div className="language-row">
                <button
                  type="button"
                  className={`chip ${locale === "en" ? "active" : ""}`}
                  onClick={() => changeLocale("en")}
                >
                  English
                </button>
                <button
                  type="button"
                  className={`chip ${locale === "id" ? "active" : ""}`}
                  onClick={() => changeLocale("id")}
                >
                  Bahasa Indonesia
                </button>
              </div>
              <div className="kv">
                <span>{strings.pos.settingsDevice}</span>
                <b>{deviceUuid}</b>
              </div>
            </article>
          ) : null}

          {section === "devices" ? (
            <>
              <PrinterSettings />
              <article className="card data-card">
                <div className="section-title">{strings.pos.settingsScanner}</div>
                <p className="muted">{strings.pos.settingsScannerHint}</p>
              </article>
              <article className="card data-card">
                <div className="section-title">{strings.pos.displayTitle}</div>
                <p className="muted">{strings.pos.displayTitle}</p>
                <div className="setting-actions">
                  <button
                    type="button"
                    className="checkout"
                    onClick={() => void openCustomerDisplay()}
                  >
                    {strings.pos.displayOpen}
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void closeCustomerDisplay()}
                  >
                    {strings.pos.displayClose}
                  </button>
                </div>
              </article>
              <article className="card data-card">
                <div className="section-title">{strings.pos.settingsBluetooth}</div>
                <p className="muted">{strings.pos.settingsBluetoothHint}</p>
              </article>
            </>
          ) : null}

          {section === "data" ? <BackupSettings /> : null}

          {section === "sync" ? (
            <article className="card data-card">
              <div className="section-title">{strings.pos.settingsServer}</div>
              <p className="muted">{API_BASE_URL}</p>
              <button
                type="button"
                className="checkout"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
              >
                {syncMutation.isPending ? strings.pos.processing : strings.pos.settingsSyncCatalog}
              </button>
              {syncMutation.error ? (
                <p className="error-box" role="alert">
                  {toApiError(syncMutation.error).message}
                </p>
              ) : null}
              {syncMutation.data ? (
                <p className="banner success" role="status">
                  {syncMutation.data.upserted} / {syncMutation.data.total}
                </p>
              ) : null}
            </article>
          ) : null}

          {section === "security" ? (
            <article className="card data-card">
              <div className="section-title">{strings.pos.settingsSecurity}</div>
              <p className="muted">{strings.pos.settingsSecurityHint}</p>
              <div className="kv">
                <span>{strings.pos.settingsDevice}</span>
                <b>{deviceUuid}</b>
              </div>
              <button type="button" className="checkout" onClick={onForgetDevice}>
                {strings.pos.logout}
              </button>
            </article>
          ) : null}

          {section === "about" ? (
            <article className="card data-card">
              <div className="section-title">{strings.appName}</div>
              <div className="kv">
                <span>{strings.pos.settingsAboutVersion}</span>
                <b>0.1.0</b>
              </div>
              <p className="muted">{strings.pos.settingsAboutLicense}</p>
            </article>
          ) : null}
        </div>
      </div>
    </section>
  );
}
