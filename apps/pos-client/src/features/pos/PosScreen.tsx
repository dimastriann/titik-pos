import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  clearDeviceSession,
  type DeviceSession,
  heartbeat,
  listProducts,
  loadConfig,
  syncCatalog,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";
import { CartPanel } from "../cart/CartPanel";
import { useCartStore } from "../cart/cart-store";
import { ProductGrid } from "../catalog/ProductGrid";

type PosScreenProps = {
  session: DeviceSession;
};

export function PosScreen({ session }: PosScreenProps) {
  const queryClient = useQueryClient();
  const addToCart = useCartStore((state) => state.add);
  const [search, setSearch] = useState("");

  const configQuery = useQuery({
    queryKey: ["config"],
    queryFn: loadConfig,
    staleTime: 60_000,
  });
  const productsQuery = useQuery({
    queryKey: ["products"],
    queryFn: listProducts,
  });

  const syncMutation = useMutation({
    mutationFn: syncCatalog,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const logoutMutation = useMutation({
    mutationFn: clearDeviceSession,
    onSuccess: () => {
      useCartStore.getState().clear();
      queryClient.clear();
    },
  });

  const autoSync = useRef(false);
  const sync = syncMutation.mutate;
  useEffect(() => {
    if (autoSync.current || !productsQuery.isSuccess) {
      return;
    }
    if (productsQuery.data.length > 0) {
      return;
    }
    autoSync.current = true;
    sync();
  }, [productsQuery.data, productsQuery.isSuccess, sync]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void heartbeat().catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const products = productsQuery.data ?? [];
  const config = configQuery.data?.data;
  const isOffline = configQuery.data?.source === "cache";
  const currency = config?.currency ?? {
    id: 0,
    name: "IDR",
    symbol: "Rp",
    decimal_places: 2,
  };

  const filteredProducts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return products;
    }
    return products.filter((product) =>
      [product.name, product.default_code, product.barcode].some((value) =>
        value.toLowerCase().includes(needle),
      ),
    );
  }, [products, search]);

  const configError = configQuery.error ? toApiError(configQuery.error) : null;
  const productsError = productsQuery.error ? toApiError(productsQuery.error) : null;
  const syncError = syncMutation.error ? toApiError(syncMutation.error) : null;

  const status = configQuery.isLoading || isOffline || configError ? "offline" : "online";
  const statusLabel = configQuery.isLoading
    ? strings.pos.statusChecking
    : status === "online"
      ? strings.pos.statusOnline
      : strings.pos.statusOffline;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="logo">T</div>
          <div className="brand-text">
            <strong>{strings.appName}</strong>
            <span>
              {config
                ? `${config.outlet.name} · ${config.user.name}`
                : `Device ${session.device_uuid.slice(0, 8)}`}
            </span>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`status-pill ${status}`}>
            <i />
            {statusLabel}
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            {strings.pos.logout}
          </button>
        </div>
      </header>

      <main className="pos-main">
        <section className="catalog-panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Katalog</p>
              <h1>{config?.outlet.name ?? "Outlet"}</h1>
              <p className="muted">{strings.pos.productCount(products.length)}</p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
            >
              {syncMutation.isPending ? strings.pos.syncing : strings.pos.sync}
            </button>
          </div>

          {isOffline || configError ? (
            <p className="banner" role="status">
              {strings.pos.offline}
            </p>
          ) : null}
          {syncMutation.data ? (
            <p className="banner success" role="status">
              {strings.pos.synced(syncMutation.data.upserted)} · total {syncMutation.data.total}
            </p>
          ) : null}
          {configError ? (
            <p className="error-box" role="alert">
              {configError.message} <code>{configError.code}</code>
            </p>
          ) : null}
          {syncError ? (
            <p className="error-box" role="alert">
              {syncError.message} <code>{syncError.code}</code>
            </p>
          ) : null}

          <label className="search-field">
            <span className="sr-only">{strings.pos.searchLabel}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={strings.pos.searchPlaceholder}
            />
          </label>

          {productsQuery.isLoading ? <p className="empty">{strings.pos.loadingProducts}</p> : null}
          {productsError ? (
            <p className="error-box" role="alert">
              {productsError.message} <code>{productsError.code}</code>
            </p>
          ) : null}
          {!productsQuery.isLoading && !productsError && products.length === 0 ? (
            <div className="empty">
              <strong>{strings.pos.noProducts}</strong>
              <span>{strings.pos.noProductsHint}</span>
            </div>
          ) : null}
          {products.length > 0 && filteredProducts.length === 0 ? (
            <p className="empty">Tidak ada produk yang cocok.</p>
          ) : null}
          {filteredProducts.length > 0 ? (
            <ProductGrid products={filteredProducts} currency={currency} onAdd={addToCart} />
          ) : null}
        </section>

        <CartPanel currency={currency} />
      </main>
    </div>
  );
}
