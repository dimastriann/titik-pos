import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";

type Health = {
  status: string;
  service: string;
  version: string;
};

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const checkBackend = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const data = await invoke<Health>("backend_health");
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkBackend();
  }, [checkBackend]);

  const status = checking ? "checking" : health ? "online" : "offline";

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo">T</div>
          <div className="brand-text">
            <strong>TitikPOS</strong>
            <span>Kopi Senja · Outlet Sudirman</span>
          </div>
        </div>
        <div className={`pill ${status}`}>
          <i />
          {checking ? "Mengecek…" : health ? "Backend online" : "Backend offline"}
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">Phase 1 · Client scaffold</p>
          <h1>POS yang tetap jalan saat offline.</h1>
          <p className="lede">
            Kerangka Tauri 2 + React dan koneksi ke Canonical API Odoo 20. Berikutnya: pairing,
            katalog, keranjang, dan sinkronisasi.
          </p>
          <div className="actions">
            <button type="button" onClick={() => void checkBackend()} disabled={checking}>
              {checking ? "Mengecek…" : "Cek backend"}
            </button>
            <span className="hint">Odoo: http://127.0.0.1:8069</span>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span>Backend health</span>
            <span className={`dot ${health ? "on" : "off"}`} />
          </div>
          {health ? (
            <dl>
              <div>
                <dt>Status</dt>
                <dd>{health.status}</dd>
              </div>
              <div>
                <dt>Service</dt>
                <dd>{health.service}</dd>
              </div>
              <div>
                <dt>Version</dt>
                <dd>{health.version}</dd>
              </div>
            </dl>
          ) : (
            <p className="error">{error ?? "Tidak dapat terhubung ke Odoo."}</p>
          )}
          <p className="muted">
            Dipanggil lewat Rust command <code>backend_health</code>.
          </p>
        </div>
      </section>
    </main>
  );
}
