import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

import { PairingScreen } from "./features/auth/PairingScreen";
import { PosScreen } from "./features/pos/PosScreen";
import { getDeviceSession } from "./lib/api";
import { type ApiError, toApiError } from "./lib/errors";
import { strings } from "./lib/strings";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  );
}

function AppShell() {
  const session = useQuery({
    queryKey: ["session"],
    queryFn: getDeviceSession,
  });

  if (session.isLoading) {
    return (
      <main className="screen-center">
        <div className="loading-card">
          <div className="logo">T</div>
          <p className="muted">{strings.common.loading}</p>
        </div>
      </main>
    );
  }

  if (session.isError) {
    return <ErrorScreen error={toApiError(session.error)} onRetry={() => void session.refetch()} />;
  }

  if (!session.data) {
    return <PairingScreen />;
  }

  return <PosScreen session={session.data} />;
}

type ErrorScreenProps = {
  error: ApiError;
  onRetry: () => void;
};

function ErrorScreen({ error, onRetry }: ErrorScreenProps) {
  return (
    <main className="screen-center">
      <section className="pairing-card">
        <p className="eyebrow">TitikPOS</p>
        <h1>{strings.common.errorTitle}</h1>
        <p className="error-box" role="alert">
          {error.message} <code>{error.code}</code>
        </p>
        <button type="button" className="pairing-submit" onClick={onRetry}>
          {strings.common.retry}
        </button>
      </section>
    </main>
  );
}
