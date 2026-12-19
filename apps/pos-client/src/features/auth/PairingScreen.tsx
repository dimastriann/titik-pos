import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";

import {
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  getOdooDatabase,
  pairDevice,
  setApiBaseUrl,
  setOdooDatabase,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

export function PairingScreen() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [serverUrl, setServerUrl] = useState(DEFAULT_API_BASE_URL);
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
  const saveServer = useMutation({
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
      ]);
    },
  });
  const pairing = useMutation({
    mutationFn: pairDevice,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["session"] });
    },
  });
  const error = pairing.error ? toApiError(pairing.error) : null;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.trim()) {
      pairing.mutate(code);
    }
  };

  return (
    <main className="screen-center">
      <section className="pairing-card">
        <div className="brand">
          <div className="logo">T</div>
          <div className="brand-text">
            <strong>{strings.appName}</strong>
            <span>Pairing perangkat</span>
          </div>
        </div>

        <p className="eyebrow">Langkah 1 · Koneksi</p>
        <h1>{strings.pairing.title}</h1>
        <p className="lede">{strings.pairing.subtitle}</p>

        <div className="server-settings">
          <label htmlFor="server-url">{strings.pairing.serverLabel}</label>
          <div className="server-row">
            <input
              id="server-url"
              value={serverUrl}
              onChange={(event) => {
                serverTouched.current = true;
                setServerUrl(event.target.value);
              }}
              placeholder={DEFAULT_API_BASE_URL}
              disabled={saveServer.isPending}
            />
            <button
              type="button"
              className="link-button"
              onClick={() => saveServer.mutate({ serverUrl, database })}
              disabled={saveServer.isPending || !serverUrl.trim()}
            >
              {saveServer.isPending ? strings.common.loading : strings.pairing.serverSave}
            </button>
          </div>
          <label htmlFor="odoo-database">{strings.pairing.databaseLabel}</label>
          <input
            id="odoo-database"
            value={database}
            onChange={(event) => {
              databaseTouched.current = true;
              setDatabase(event.target.value);
            }}
            placeholder={strings.pairing.databasePlaceholder}
            autoComplete="off"
            disabled={saveServer.isPending}
          />
          <p className="muted">{strings.pairing.databaseHint}</p>
          {saveServer.error ? (
            <p className="error-box" role="alert">
              {toApiError(saveServer.error).message}
            </p>
          ) : null}
          {saveServer.isSuccess ? (
            <p className="muted" role="status">
              {strings.pairing.serverSaved}
            </p>
          ) : null}
        </div>

        <form className="pairing-form" onSubmit={submit}>
          <label htmlFor="pairing-code">{strings.pairing.codeLabel}</label>
          <input
            id="pairing-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder={strings.pairing.codePlaceholder}
            autoComplete="one-time-code"
            disabled={pairing.isPending}
          />
          {error ? (
            <p className="error-box" role="alert">
              {error.message} <code>{error.code}</code>
            </p>
          ) : null}
          <button
            type="submit"
            className="pairing-submit"
            disabled={pairing.isPending || !code.trim()}
          >
            {pairing.isPending ? strings.pairing.submitting : strings.pairing.submit}
          </button>
        </form>

        <p className="muted">{strings.pairing.hint}</p>
        <p className="muted">
          {strings.pairing.backend(
            database.trim()
              ? `${serverUrl || DEFAULT_API_BASE_URL} (${database.trim()})`
              : serverUrl || DEFAULT_API_BASE_URL,
          )}
        </p>
      </section>
    </main>
  );
}
