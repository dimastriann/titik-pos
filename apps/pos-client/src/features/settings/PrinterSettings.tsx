import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { getPrinterProfile, type PrinterProfile, setPrinterProfile } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

export function PrinterSettings() {
  const queryClient = useQueryClient();
  const [printer, setPrinter] = useState<PrinterProfile>({
    kind: "spool",
    host: "",
    port: 9100,
    drawer_kick: false,
  });
  const [notice, setNotice] = useState<string | null>(null);
  const printerQuery = useQuery({ queryKey: ["printerProfile"], queryFn: getPrinterProfile });

  useEffect(() => {
    if (printerQuery.data) {
      setPrinter(printerQuery.data);
    }
  }, [printerQuery.data]);

  const printerMutation = useMutation({
    mutationFn: setPrinterProfile,
    onSuccess: async () => {
      setNotice(strings.pos.printerSaved);
      await queryClient.invalidateQueries({ queryKey: ["printerProfile"] });
    },
  });

  return (
    <article className="card data-card">
      <div className="section-title">{strings.pos.printerTitle}</div>
      {printerMutation.error ? (
        <p className="error-box" role="alert">
          {toApiError(printerMutation.error).message}
        </p>
      ) : null}
      {notice ? (
        <p className="banner success" role="status">
          {notice}
        </p>
      ) : null}
      <label className="input-field">
        <span>{strings.pos.printerKind}</span>
        <select
          value={printer.kind}
          onChange={(event) =>
            setPrinter((current) => ({
              ...current,
              kind: event.target.value === "network" ? "network" : "spool",
            }))
          }
        >
          <option value="spool">{strings.pos.printerSpool}</option>
          <option value="network">{strings.pos.printerNetwork}</option>
        </select>
      </label>
      {printer.kind === "network" ? (
        <>
          <label className="input-field">
            <span>{strings.pos.printerHost}</span>
            <input
              value={printer.host}
              onChange={(event) =>
                setPrinter((current) => ({ ...current, host: event.target.value }))
              }
            />
          </label>
          <label className="input-field">
            <span>{strings.pos.printerPort}</span>
            <input
              type="number"
              min="1"
              max="65535"
              value={printer.port}
              onChange={(event) =>
                setPrinter((current) => ({ ...current, port: Number(event.target.value) }))
              }
            />
          </label>
        </>
      ) : null}
      <label className="check-row">
        <input
          type="checkbox"
          checked={printer.drawer_kick}
          onChange={(event) =>
            setPrinter((current) => ({ ...current, drawer_kick: event.target.checked }))
          }
        />
        <span>{strings.pos.printerDrawer}</span>
      </label>
      <button
        type="button"
        className="checkout"
        onClick={() => printerMutation.mutate(printer)}
        disabled={printerMutation.isPending}
      >
        {printerMutation.isPending ? strings.pos.processing : strings.pos.printerSave}
      </button>
    </article>
  );
}
