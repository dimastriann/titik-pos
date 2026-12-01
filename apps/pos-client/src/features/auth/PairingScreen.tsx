import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { API_BASE_URL, pairDevice } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

export function PairingScreen() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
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
        <p className="muted">{strings.pairing.backend(API_BASE_URL)}</p>
      </section>
    </main>
  );
}
