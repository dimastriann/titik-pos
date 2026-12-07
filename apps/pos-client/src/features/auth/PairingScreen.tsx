import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { DEFAULT_API_BASE_URL, getApiBaseUrl, pairDevice, setApiBaseUrl } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

export function PairingScreen() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [serverUrl, setServerUrl] = useState(DEFAULT_API_BASE_URL);
  const serverInitialized = useRef(false);
  const serverTouched = useRef(false);
  const baseUrlQuery = useQuery({
    queryKey: ["apiBaseUrl"],
    queryFn: getApiBaseUrl,
    retry: false,
  });
  useEffect(() => {
    if (baseUrlQuery.data && !serverInitialized.current && !serverTouched.current) {
      serverInitialized.current = true;
      setServerUrl(baseUrlQuery.data);
    }
  }, [baseUrlQuery.data]);
  const saveServer = useMutation({
    mutationFn: setApiBaseUrl,
    onSuccess: async (value) => {
      setServerUrl(value);
      await queryClient.invalidateQueries({ queryKey: ["apiBaseUrl"] });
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
              onClick={() => saveServer.mutate(serverUrl)}
              disabled={saveServer.isPending || !serverUrl.trim()}
            >
              {saveServer.isPending ? strings.common.loading : strings.pairing.serverSave}
            </button>
          </div>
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
        <p className="muted">{strings.pairing.backend(serverUrl || DEFAULT_API_BASE_URL)}</p>
      </section>
    </main>
  );
}
