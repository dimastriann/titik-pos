import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { backupDatabase, listBackups, restoreBackup } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

export function BackupSettings() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const backupsQuery = useQuery({ queryKey: ["backups"], queryFn: listBackups });
  const backupMutation = useMutation({
    mutationFn: backupDatabase,
    onSuccess: async (path) => {
      setNotice(strings.pos.dataBackupDone(path));
      await queryClient.invalidateQueries({ queryKey: ["backups"] });
    },
  });
  const restoreMutation = useMutation({
    mutationFn: restoreBackup,
    onSuccess: () => setNotice(strings.pos.dataRestoreDone),
  });

  const error = backupMutation.error || restoreMutation.error || backupsQuery.error;

  return (
    <article className="card data-card">
      <div className="section-title">{strings.pos.dataBackups}</div>
      {error ? (
        <p className="error-box" role="alert">
          {toApiError(error).message}
        </p>
      ) : null}
      {notice ? (
        <p className="banner success" role="status">
          {notice}
        </p>
      ) : null}
      <button
        type="button"
        className="checkout"
        onClick={() => backupMutation.mutate()}
        disabled={backupMutation.isPending}
      >
        {backupMutation.isPending ? strings.pos.processing : strings.pos.dataBackup}
      </button>
      {backupsQuery.isLoading ? <p className="empty">{strings.common.loading}</p> : null}
      {backupsQuery.data?.length === 0 ? (
        <p className="empty">{strings.pos.dataEmptyBackups}</p>
      ) : null}
      <div className="backup-list">
        {backupsQuery.data?.map((file) => (
          <div className="backup-row" key={file.name}>
            <div>
              <strong>{file.name}</strong>
              <span>{file.created_at}</span>
            </div>
            <button
              type="button"
              className="link-button"
              onClick={() => restoreMutation.mutate(file.name)}
              disabled={restoreMutation.isPending}
            >
              {strings.pos.dataRestore}
            </button>
          </div>
        ))}
      </div>
    </article>
  );
}
