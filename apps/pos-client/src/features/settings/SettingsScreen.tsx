import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useRef, useState } from "react";

import {
  closeCustomerDisplay,
  getApiBaseUrl,
  getOdooDatabase,
  openCustomerDisplay,
  setApiBaseUrl,
  setOdooDatabase,
  syncCatalog,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { getLocale, type Locale, setLocale } from "../../lib/i18n";
import { strings } from "../../lib/strings";
import { BackupSettings } from "./BackupSettings";
import { PrinterSettings } from "./PrinterSettings";

type Section = "general" | "devices" | "data" | "sync" | "security" | "about";

type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available"; update: Update; version: string; notes: string }
  | { kind: "downloading"; percent: number | null }
  | { kind: "restarting" }
  | { kind: "upToDate" }
  | { kind: "error"; message: string };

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
  const queryClient = useQueryClient();
  const [section, setSection] = useState<Section>("general");
  const syncMutation = useMutation({ mutationFn: syncCatalog });
  const [locale, setLocaleState] = useState<Locale>(() => getLocale());
  const [updateState, setUpdateState] = useState<UpdateState>({ kind: "idle" });
  const [serverUrl, setServerUrl] = useState("");
  const [database, setDatabase] = useState("");
  const serverInitialized = useRef(false);
  const serverTouched = useRef(false);
  const databaseInitialized = useRef(false);
  const databaseTouched = useRef(false);
  const baseUrlQuery = useQuery({
    queryKey: ["apiBaseUrl"],
    queryFn: getApiBaseUrl,
    retry: false,
  });
  const databaseQuery = useQuery({
    queryKey: ["odooDatabase"],
    queryFn: getOdooDatabase,
    retry: false,
  });
  useEffect(() => {
    if (baseUrlQuery.data && !serverInitialized.current && !serverTouched.current) {
      serverInitialized.current = true;
      setServerUrl(baseUrlQuery.data);
    }
  }, [baseUrlQuery.data]);
  useEffect(() => {
    if (
      databaseQuery.data !== undefined &&
      !databaseInitialized.current &&
      !databaseTouched.current
    ) {
      databaseInitialized.current = true;
      setDatabase(databaseQuery.data);
    }
  }, [databaseQuery.data]);
  const saveServerMutation = useMutation({
    mutationFn: async (input: { serverUrl: string; database: string }) => {
      const url = await setApiBaseUrl(input.serverUrl);
      const savedDatabase = await setOdooDatabase(input.database);
      return { url, database: savedDatabase };
    },
    onSuccess: async (value) => {
      setServerUrl(value.url);
      setDatabase(value.database);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["apiBaseUrl"] }),
        queryClient.invalidateQueries({ queryKey: ["odooDatabase"] }),
        queryClient.invalidateQueries({ queryKey: ["health"] }),
      ]);
    },
  });

  const changeLocale = (next: Locale) => {
    setLocaleState(next);
    setLocale(next);
  };

  const checkForUpdates = async () => {
    setUpdateState({ kind: "checking" });
    try {
      const update = await check();
      if (!update) {
        setUpdateState({ kind: "upToDate" });
        return;
      }
      setUpdateState({
        kind: "available",
        update,
        version: update.version,
        notes: update.body ?? "",
      });
    } catch (error) {
      setUpdateState({
        kind: "error",
        message: error instanceof Error ? error.message : strings.pos.updateFailed,
      });
    }
  };

  const installUpdate = async (update: Update) => {
    setUpdateState({ kind: "downloading", percent: null });
    try {
      let total = 0;
      let downloaded = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
          setUpdateState({ kind: "downloading", percent: total > 0 ? 0 : null });
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setUpdateState({
            kind: "downloading",
            percent: total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : null,
          });
        } else {
          setUpdateState({ kind: "restarting" });
        }
      });
      await relaunch();
    } catch (error) {
      setUpdateState({
        kind: "error",
        message: error instanceof Error ? error.message : strings.pos.updateFailed,
      });
    }
  };

  const updateBusy =
    updateState.kind === "checking" ||
    updateState.kind === "downloading" ||
    updateState.kind === "restarting";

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
              <div className="server-row">
                <input
                  aria-label={strings.pos.settingsServer}
                  value={serverUrl}
                  onChange={(event) => {
                    serverTouched.current = true;
                    setServerUrl(event.target.value);
                  }}
                  disabled={saveServerMutation.isPending}
                />
                <button
                  type="button"
                  className="link-button"
                  onClick={() => saveServerMutation.mutate({ serverUrl, database })}
                  disabled={saveServerMutation.isPending || !serverUrl.trim()}
                >
                  {saveServerMutation.isPending
                    ? strings.pos.processing
                    : strings.pos.settingsServerSave}
                </button>
              </div>
              <label className="input-field">
                <span>{strings.pos.settingsDatabaseLabel}</span>
                <input
                  aria-label={strings.pos.settingsDatabaseLabel}
                  value={database}
                  onChange={(event) => {
                    databaseTouched.current = true;
                    setDatabase(event.target.value);
                  }}
                  disabled={saveServerMutation.isPending}
                />
              </label>
              <p className="muted">{strings.pos.settingsDatabaseHint}</p>
              {saveServerMutation.error ? (
                <p className="error-box" role="alert">
                  {toApiError(saveServerMutation.error).message}
                </p>
              ) : null}
              {saveServerMutation.isSuccess ? (
                <p className="banner success" role="status">
                  {strings.pos.settingsServerSaved}
                </p>
              ) : null}
              <p className="muted">{strings.pos.settingsServerHint}</p>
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
            <>
              <article className="card data-card">
                <div className="section-title">{strings.appName}</div>
                <div className="kv">
                  <span>{strings.pos.settingsAboutVersion}</span>
                  <b>{__APP_VERSION__}</b>
                </div>
                <p className="muted">{strings.pos.settingsAboutLicense}</p>
              </article>
              <article className="card data-card">
                <div className="section-title">{strings.pos.settingsAboutUpdates}</div>
                <div className="setting-actions">
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void checkForUpdates()}
                    disabled={updateBusy}
                  >
                    {updateState.kind === "checking"
                      ? strings.pos.updateChecking
                      : strings.pos.updateCheck}
                  </button>
                </div>
                {updateState.kind === "available" ? (
                  <>
                    <p className="banner success" role="status">
                      {strings.pos.updateAvailable(updateState.version)}
                    </p>
                    {updateState.notes ? <p className="muted">{updateState.notes}</p> : null}
                    <button
                      type="button"
                      className="checkout"
                      onClick={() => void installUpdate(updateState.update)}
                      disabled={updateBusy}
                    >
                      {strings.pos.updateInstall}
                    </button>
                  </>
                ) : null}
                {updateState.kind === "downloading" || updateState.kind === "restarting" ? (
                  <p className="banner" role="status">
                    {updateState.kind === "downloading"
                      ? strings.pos.updateDownloading(updateState.percent)
                      : strings.pos.updateRestarting}
                  </p>
                ) : null}
                {updateState.kind === "upToDate" ? (
                  <p className="banner success" role="status">
                    {strings.pos.updateUpToDate}
                  </p>
                ) : null}
                {updateState.kind === "error" ? (
                  <p className="error-box" role="alert">
                    {updateState.message}
                  </p>
                ) : null}
              </article>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
