import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  backendHealth,
  type Coupon,
  type Customer,
  type CustomerDisplayPayload,
  clearDeviceSession,
  createCustomer,
  type DeviceSession,
  discardHeldOrder,
  getOrderDetail,
  getShiftStatus,
  type HoldOrderRequest,
  heartbeat,
  holdOrder,
  type LocalOrder,
  listCustomers,
  listHeldOrders,
  listOrders,
  listProducts,
  loadConfig,
  openCustomerDisplay,
  pendingOrderCount,
  printReceipt,
  resumeHeldOrder,
  retryOrder,
  setCustomerDisplayState,
  syncCatalog,
  syncPendingOrders,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { getLocale, otherLocale, setLocale } from "../../lib/i18n";
import { filterProducts, findExactMatches, productsInCategory } from "../../lib/product-search";
import { resolveShortcut } from "../../lib/shortcuts";
import { strings } from "../../lib/strings";
import { applyOrderDiscount, calculateCartTotals, calculateLineTotals } from "../../lib/tax";
import { CartPanel } from "../cart/CartPanel";
import { CouponDialog } from "../cart/CouponDialog";
import { CustomerDialog } from "../cart/CustomerDialog";
import { type CartLine, cartTotals, useCartStore } from "../cart/cart-store";
import { OrderDiscountDialog } from "../cart/OrderDiscountDialog";
import { ProductGrid } from "../catalog/ProductGrid";
import { NeedsReviewScreen } from "../orders/NeedsReviewScreen";
import { OrderDetailScreen } from "../orders/OrderDetailScreen";
import { OrdersScreen } from "../orders/OrdersScreen";
import { PaymentDialog } from "../payment/PaymentDialog";
import { ReceiptDialog } from "../payment/ReceiptDialog";
import { PreOrderScreen } from "../preorder/PreOrderScreen";
import { DataScreen } from "../reports/DataScreen";
import { SettingsScreen } from "../settings/SettingsScreen";
import { CashDialog } from "../shift/CashDialog";
import { ShiftDialog } from "../shift/ShiftDialog";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";

type PosScreenProps = {
  session: DeviceSession;
};

type ReceiptState = {
  order: LocalOrder;
  methodName: string;
  lines: CartLine[];
  serverReference: string | null;
  serverName: string | null;
  sync: "pending" | "synced" | "review";
};

export function PosScreen({ session }: PosScreenProps) {
  const queryClient = useQueryClient();
  const addToCart = useCartStore((state) => state.add);
  const cartLines = useCartStore((state) => state.lines);
  const note = useCartStore((state) => state.note);
  const customerId = useCartStore((state) => state.customerId);
  const orderDiscountType = useCartStore((state) => state.orderDiscountType);
  const orderDiscountValue = useCartStore((state) => state.orderDiscountValue);
  const orderDiscountReason = useCartStore((state) => state.orderDiscountReason);
  const setCustomer = useCartStore((state) => state.setCustomer);
  const setOrderDiscount = useCartStore((state) => state.setOrderDiscount);
  const clearCart = useCartStore((state) => state.clear);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [orderSearch, setOrderSearch] = useState("");
  const [screen, setScreen] = useState<"pre" | "pos" | "orders" | "review" | "data" | "settings">(
    "pre",
  );
  const [offlineBypass, setOfflineBypass] = useState(false);
  const [startInitialized, setStartInitialized] = useState(false);
  const [orderDetailId, setOrderDetailId] = useState<string | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [discountDialogOpen, setDiscountDialogOpen] = useState(false);
  const [couponDialogOpen, setCouponDialogOpen] = useState(false);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [shiftDialog, setShiftDialog] = useState<"open" | "close" | null>(null);
  const [cashDialogOpen, setCashDialogOpen] = useState(false);
  const [actionMenuOpen, setActionMenuOpen] = useState(false);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [activeHoldId, setActiveHoldId] = useState<string | null>(null);
  const [holdWarning, setHoldWarning] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const configQuery = useQuery({
    queryKey: ["config"],
    queryFn: loadConfig,
    staleTime: 60_000,
  });
  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: backendHealth,
    refetchInterval: 15_000,
    retry: false,
  });
  const productsQuery = useQuery({
    queryKey: ["products"],
    queryFn: listProducts,
  });
  const shiftQuery = useQuery({
    queryKey: ["shift"],
    queryFn: getShiftStatus,
    refetchInterval: 30_000,
  });
  const pendingQuery = useQuery({
    queryKey: ["pendingOrders"],
    queryFn: pendingOrderCount,
    refetchInterval: 30_000,
  });
  const heldQuery = useQuery({
    queryKey: ["heldOrders"],
    queryFn: listHeldOrders,
    refetchInterval: 30_000,
  });
  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: listCustomers,
    staleTime: 60_000,
    retry: false,
  });
  const createCustomerMutation = useMutation({
    mutationFn: createCustomer,
    onSuccess: (customer) => {
      queryClient.setQueryData<Customer[]>(["customers"], (current = []) => [
        ...current.filter((item) => item.id !== customer.id),
        customer,
      ]);
    },
  });
  const reviewQuery = useQuery({
    queryKey: ["reviewOrders"],
    queryFn: async () => {
      const orders = await listOrders();
      return orders.filter((order) => order.status === "needs_review");
    },
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (startInitialized || !shiftQuery.isSuccess) {
      return;
    }
    setStartInitialized(true);
    if (shiftQuery.data?.status === "closed" && !offlineBypass) {
      setScreen("pre");
    } else {
      setScreen("pos");
    }
  }, [shiftQuery.isSuccess, shiftQuery.data?.status, offlineBypass, startInitialized]);

  const syncMutation = useMutation({
    mutationFn: syncCatalog,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const syncPendingMutation = useMutation({
    mutationFn: syncPendingOrders,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pendingOrders"] });
    },
  });
  const retryReviewMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      for (const orderId of orderIds) {
        await retryOrder(orderId);
      }
      await syncPendingOrders();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["reviewOrders"] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["pendingOrders"] }),
      ]);
    },
  });
  const logoutMutation = useMutation({
    mutationFn: clearDeviceSession,
    onSuccess: () => {
      useCartStore.getState().clear();
      setActiveHoldId(null);
      queryClient.setQueryData(["session"], null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== "session",
      });
    },
  });
  const holdMutation = useMutation({
    mutationFn: ({ request, orderId }: { request: HoldOrderRequest; orderId: string | null }) =>
      holdOrder(request, orderId),
    onSuccess: async () => {
      clearCart();
      setActiveHoldId(null);
      await queryClient.invalidateQueries({ queryKey: ["heldOrders"] });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
  const resumeMutation = useMutation({
    mutationFn: resumeHeldOrder,
    onSuccess: (held) => {
      useCartStore.getState().setLines(
        held.lines.map(({ product, qty, discount }) => ({
          product,
          qty,
          discount,
        })),
      );
      setCustomer(held.customer_id ?? null);
      setOrderDiscount(
        held.order_discount_type ?? "percent",
        held.order_discount ?? 0,
        held.order_discount_reason ?? "",
      );
      setActiveHoldId(held.order.id);
      setScreen("pos");
      setOrderDetailId(null);
      setPaymentOpen(false);
      setReceipt(null);
      setShiftDialog(null);
      setCustomerDialogOpen(false);
      setCashDialogOpen(false);
    },
  });
  const discardMutation = useMutation({
    mutationFn: discardHeldOrder,
    onSuccess: async (_result, orderId) => {
      if (activeHoldId === orderId) {
        clearCart();
        setActiveHoldId(null);
      }
      await queryClient.invalidateQueries({ queryKey: ["heldOrders"] });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const autoSync = useRef(false);
  const sync = syncMutation.mutate;
  useEffect(() => {
    if (autoSync.current || !productsQuery.isSuccess) {
      return;
    }
    const data = productsQuery.data;
    const missingTax = data.some(
      (product) => product.tax_ids.length > 0 && product.taxes.length === 0,
    );
    if (data.length > 0 && !missingTax) {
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
  const isOffline = configQuery.data?.source === "cache" || healthQuery.isError;
  const taxIncomplete = products.some(
    (product) => product.tax_ids.length > 0 && product.taxes.length === 0,
  );
  const permissions = config?.permissions ?? {
    can_close_shift: false,
    can_refund: false,
    can_void: false,
    can_settings: false,
    can_reports: false,
    can_manage_cash: false,
    can_approve_discount: false,
  };

  useEffect(() => {
    if (
      (screen === "settings" && !permissions.can_settings) ||
      (screen === "data" && !permissions.can_reports)
    ) {
      setScreen("pos");
    }
  }, [screen, permissions.can_settings, permissions.can_reports]);

  const goToScreen = (next: "pos" | "orders" | "review" | "data" | "settings") => {
    setScreen(next);
    setOrderDetailId(null);
    setPaymentOpen(false);
    setReceipt(null);
    setShiftDialog(null);
    setActionMenuOpen(false);
  };

  const shiftIsOpen = shiftQuery.data?.status === "open";
  const actionItems: ActionMenuItem[] = [
    {
      id: "customer-display",
      label: strings.pos.displayTitle,
      icon: "CD",
      onClick: () => void openCustomerDisplay(),
    },
    ...(permissions.can_settings
      ? [
          {
            id: "reload",
            label: strings.pos.settingsSyncCatalog,
            icon: "SY",
            disabled: syncMutation.isPending,
            onClick: () => syncMutation.mutate(),
          },
          {
            id: "settings",
            label: strings.pos.settingsNav,
            icon: "ST",
            onClick: () => goToScreen("settings"),
          },
        ]
      : []),
    ...(permissions.can_reports
      ? [
          {
            id: "reports",
            label: strings.pos.dataNav,
            icon: "RP",
            onClick: () => goToScreen("data"),
          },
        ]
      : []),
    ...(shiftIsOpen && permissions.can_manage_cash
      ? [
          {
            id: "cash",
            label: strings.pos.cashMovement,
            icon: "Rp",
            onClick: () => setCashDialogOpen(true),
          },
        ]
      : []),
    {
      id: "shift",
      label: shiftIsOpen ? strings.pos.closeShift : strings.pos.openShift,
      icon: "SH",
      tone: shiftIsOpen ? "danger" : "default",
      disabled: shiftQuery.isLoading || (shiftIsOpen && !permissions.can_close_shift),
      onClick: () => setShiftDialog(shiftIsOpen ? "close" : "open"),
    },
    {
      id: "forget",
      label: strings.pos.logout,
      icon: "FD",
      tone: "danger",
      onClick: () => logoutMutation.mutate(),
    },
  ];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = resolveShortcut(event.key, {
        screen,
        receiptOpen: Boolean(receipt),
        shiftDialogOpen: Boolean(shiftDialog),
        paymentOpen,
        discountDialogOpen: discountDialogOpen || couponDialogOpen,
        customerDialogOpen,
        cashDialogOpen,
        actionMenuOpen,
        orderDetailOpen: Boolean(orderDetailId),
        cartCount: cartLines.length,
        canPay: Boolean(config) && !taxIncomplete,
      });
      if (!action) {
        return;
      }
      event.preventDefault();
      if (action === "focusProductSearch" || action === "focusOrderSearch") {
        searchRef.current?.focus();
      } else if (action === "openPayment") {
        setPaymentOpen(true);
      } else if (receipt) {
        setReceipt(null);
      } else if (shiftDialog) {
        setShiftDialog(null);
      } else if (paymentOpen) {
        setPaymentOpen(false);
      } else if (couponDialogOpen) {
        setCouponDialogOpen(false);
      } else if (discountDialogOpen) {
        setDiscountDialogOpen(false);
      } else if (customerDialogOpen) {
        setCustomerDialogOpen(false);
      } else if (cashDialogOpen) {
        setCashDialogOpen(false);
      } else if (actionMenuOpen) {
        setActionMenuOpen(false);
      } else if (orderDetailId) {
        setOrderDetailId(null);
      } else if (screen !== "pos") {
        setScreen("pos");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    screen,
    receipt,
    shiftDialog,
    paymentOpen,
    discountDialogOpen,
    couponDialogOpen,
    customerDialogOpen,
    cashDialogOpen,
    actionMenuOpen,
    orderDetailId,
    cartLines.length,
    config,
    taxIncomplete,
  ]);

  const currency = config?.currency ?? {
    id: 0,
    name: "IDR",
    symbol: "Rp",
    decimal_places: 2,
  };
  const orderDiscount =
    orderDiscountValue > 0 ? { type: orderDiscountType, value: orderDiscountValue } : null;
  const couponCode = orderDiscountReason.startsWith("coupon:")
    ? orderDiscountReason.slice("coupon:".length)
    : null;
  const couponSubtotal = calculateCartTotals(cartLines, currency.decimal_places).subtotal;

  const displayPayload = useMemo<CustomerDisplayPayload>(() => {
    const totals = calculateCartTotals(cartLines, currency.decimal_places, orderDiscount);
    return {
      lines: applyOrderDiscount(cartLines, orderDiscount).map(({ product, qty, discount }) => {
        const line = calculateLineTotals({ product, qty, discount }, currency.decimal_places);
        return { name: product.name, qty, total: line.total };
      }),
      item_count: cartTotals(cartLines).itemCount,
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
      payments: [],
      change: 0,
      state: "draft",
      note,
      outlet: config?.outlet.name ?? "TitikPOS",
      cashier: config?.user.name ?? "-",
    };
  }, [
    cartLines,
    note,
    orderDiscount,
    currency.decimal_places,
    config?.outlet.name,
    config?.user.name,
  ]);

  useEffect(() => {
    void setCustomerDisplayState(displayPayload).catch(() => undefined);
  }, [displayPayload]);

  const categories = useMemo(
    () =>
      [...new Set(products.flatMap((product) => product.category_names ?? []))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [products],
  );
  const categoryProducts = useMemo(
    () => productsInCategory(products, categoryFilter),
    [products, categoryFilter],
  );
  const filteredProducts = useMemo(
    () => filterProducts(categoryProducts, search),
    [categoryProducts, search],
  );
  const scanMatches = useMemo(() => {
    const exact = findExactMatches(categoryProducts, search);
    return exact.length > 0 ? exact : filteredProducts;
  }, [categoryProducts, search, filteredProducts]);

  const configError = configQuery.error ? toApiError(configQuery.error) : null;
  const productsError = productsQuery.error ? toApiError(productsQuery.error) : null;
  const syncError = syncMutation.error ? toApiError(syncMutation.error) : null;

  const status = configQuery.isLoading || isOffline || configError ? "offline" : "online";
  const statusLabel = configQuery.isLoading
    ? strings.pos.statusChecking
    : status === "online"
      ? strings.pos.statusOnline
      : strings.pos.statusOffline;

  const holdError =
    holdWarning ??
    (holdMutation.error
      ? toApiError(holdMutation.error).message
      : resumeMutation.error
        ? toApiError(resumeMutation.error).message
        : discardMutation.error
          ? toApiError(discardMutation.error).message
          : heldQuery.error
            ? toApiError(heldQuery.error).message
            : null);

  const holdCurrentCart = () => {
    if (cartLines.length === 0) {
      return;
    }
    setHoldWarning(null);
    const totals = calculateCartTotals(cartLines, currency.decimal_places, orderDiscount);
    const request: HoldOrderRequest = {
      lines: cartLines.map(({ product, qty, discount }) => {
        const line = calculateLineTotals({ product, qty, discount }, currency.decimal_places);
        return {
          product,
          qty,
          discount,
          subtotal: line.subtotal,
          tax: line.tax,
          total: line.total,
        };
      }),
      subtotal: totals.subtotal,
      discount: totals.discount,
      tax: totals.tax,
      total: totals.total,
      note,
      customer_id: customerId,
      order_discount: orderDiscount?.value ?? 0,
      order_discount_type: orderDiscount?.type ?? "percent",
      order_discount_reason: orderDiscountReason,
    };
    holdMutation.mutate({ request, orderId: activeHoldId });
  };

  const resumeHeld = (orderId: string) => {
    if (cartLines.length > 0 && activeHoldId !== orderId) {
      setHoldWarning(strings.pos.holdCartNotEmpty);
      return;
    }
    setHoldWarning(null);
    resumeMutation.mutate(orderId);
  };

  const discardHeld = (orderId: string) => {
    setHoldWarning(null);
    discardMutation.mutate(orderId);
  };

  const handlePrint = async (orderId: string) => {
    try {
      const path = await printReceipt(orderId);
      setPrintNotice(strings.pos.printSaved(path));
    } catch (err) {
      setPrintNotice(toApiError(err).message);
    }
  };

  const handlePaid = (order: LocalOrder, meta: { methodName: string }) => {
    const receiptLines = cartLines;
    void setCustomerDisplayState({
      ...displayPayload,
      state: "paid",
      payments: [{ name: meta.methodName, amount: order.total }],
      change: order.change,
      total: order.total,
    }).catch(() => undefined);
    setPaymentOpen(false);
    clearCart();
    setActiveHoldId(null);
    setHoldWarning(null);
    setPrintNotice(null);
    void queryClient.invalidateQueries({ queryKey: ["heldOrders"] });
    setReceipt({
      order,
      methodName: meta.methodName,
      lines: receiptLines,
      serverReference: null,
      serverName: null,
      sync: "pending",
    });
    void syncPendingOrders()
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ["pendingOrders"] });
        const detail = await getOrderDetail(order.id).catch(() => null);
        setReceipt((current) => {
          if (!current || current.order.id !== order.id) {
            return current;
          }
          const status = detail?.order.status;
          return {
            ...current,
            serverReference: detail?.server_reference ?? null,
            serverName: detail?.server_name ?? null,
            sync: status === "synced" ? "synced" : status === "needs_review" ? "review" : "pending",
          };
        });
      })
      .catch(() => undefined);
  };

  return (
    <div className={`app-shell ${screen === "pos" ? "pos-shell" : ""}`}>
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
        {!paymentOpen &&
        !receipt &&
        !shiftDialog &&
        !orderDetailId &&
        screen !== "review" &&
        screen !== "data" &&
        screen !== "settings" &&
        screen !== "pre" ? (
          <div className="search">
            <span aria-hidden="true">⌕</span>
            <input
              ref={searchRef}
              type="search"
              value={screen === "orders" ? orderSearch : search}
              onChange={(event) => {
                if (screen === "orders") {
                  setOrderSearch(event.target.value);
                } else {
                  setSearch(event.target.value);
                  setScanNotice(null);
                }
              }}
              placeholder={
                screen === "orders"
                  ? strings.pos.ordersSearchPlaceholder
                  : strings.pos.searchPlaceholder
              }
              aria-label={
                screen === "orders" ? strings.pos.ordersSearchPlaceholder : strings.pos.searchLabel
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || screen !== "pos") {
                  return;
                }
                event.preventDefault();
                if (scanMatches.length === 1) {
                  addToCart(scanMatches[0]);
                  setSearch("");
                  setScanNotice(null);
                } else if (scanMatches.length === 0) {
                  setScanNotice(strings.pos.scanNoMatch);
                } else {
                  setScanNotice(strings.pos.scanMultipleMatches);
                }
              }}
            />
            <span className="kbd">{screen === "orders" ? "F3" : "F2"}</span>
          </div>
        ) : null}
        {screen === "pre" ? (
          <div className="topbar-actions">
            <span className={`status-pill ${status}`}>
              <i />
              {statusLabel}
            </span>
            <div className="pre-topbar-user">
              <div className="pre-avatar">
                {(config?.user.name ?? session.device_uuid).slice(0, 1).toUpperCase()}
              </div>
              <div>
                <b>{config?.user.name ?? strings.pos.cashierNav}</b>
                <small>{session.device_uuid.slice(0, 8)}</small>
              </div>
            </div>
          </div>
        ) : (
          <div className="topbar-actions">
            <div className="screen-nav">
              <button
                type="button"
                className={`screen-nav-button ${screen === "pos" ? "active" : ""}`}
                onClick={() => {
                  setScreen("pos");
                  setOrderDetailId(null);
                }}
              >
                {strings.pos.cashierNav}
              </button>
              <button
                type="button"
                className={`screen-nav-button ${screen === "orders" ? "active" : ""}`}
                onClick={() => {
                  setScreen("orders");
                  setOrderDetailId(null);
                  setPaymentOpen(false);
                  setReceipt(null);
                  setShiftDialog(null);
                }}
              >
                {strings.pos.ordersNav}
              </button>
              <button
                type="button"
                className={`screen-nav-button ${screen === "review" ? "active" : ""}`}
                onClick={() => {
                  setScreen("review");
                  setOrderDetailId(null);
                  setPaymentOpen(false);
                  setReceipt(null);
                  setShiftDialog(null);
                }}
              >
                {strings.pos.reviewNav}
                {reviewQuery.data && reviewQuery.data.length > 0
                  ? ` (${reviewQuery.data.length})`
                  : ""}
              </button>
            </div>
            <span className={`status-pill ${status}`}>
              <i />
              {statusLabel}
            </span>
            <button
              type="button"
              className="link-button"
              aria-label={strings.common.language}
              onClick={() => setLocale(otherLocale())}
            >
              {getLocale().toUpperCase()}
            </button>
            <button
              type="button"
              className="action-menu-button"
              aria-label={strings.pos.actions}
              onClick={() => setActionMenuOpen(true)}
            >
              <span aria-hidden="true">{"\u2630"}</span>
            </button>
          </div>
        )}
      </header>

      {receipt ? (
        <ReceiptDialog
          order={receipt.order}
          currency={currency}
          methodName={receipt.methodName}
          syncState={receipt.sync}
          lines={receipt.lines}
          serverReference={receipt.serverReference}
          serverName={receipt.serverName}
          outletName={config?.outlet.name ?? "Outlet"}
          cashierName={config?.user.name ?? "-"}
          printNotice={printNotice}
          onPrint={() => void handlePrint(receipt.order.id)}
          onNewSale={() => setReceipt(null)}
        />
      ) : actionMenuOpen ? (
        <ActionMenu actions={actionItems} onClose={() => setActionMenuOpen(false)} />
      ) : customerDialogOpen ? (
        <CustomerDialog
          customers={(customersQuery.data ?? []).filter((customer) => customer.active)}
          selectedId={customerId}
          onSelect={(id) => {
            setCustomer(id);
            setCustomerDialogOpen(false);
          }}
          onClose={() => setCustomerDialogOpen(false)}
          onCreate={(input) => createCustomerMutation.mutateAsync(input)}
        />
      ) : couponDialogOpen ? (
        <CouponDialog
          coupons={config?.coupons ?? []}
          currency={currency}
          subtotal={couponSubtotal}
          currentCode={couponCode}
          onApply={(coupon: Coupon) => {
            setOrderDiscount(coupon.discount_type, coupon.discount_value, `coupon:${coupon.code}`);
            setCouponDialogOpen(false);
          }}
          onRemove={() => {
            setOrderDiscount("percent", 0, "");
            setCouponDialogOpen(false);
          }}
          onClose={() => setCouponDialogOpen(false)}
        />
      ) : discountDialogOpen ? (
        <OrderDiscountDialog
          currency={currency}
          lines={cartLines}
          orderDiscountType={orderDiscountType}
          orderDiscountValue={orderDiscountValue}
          orderDiscountReason={orderDiscountReason}
          canApprove={permissions.can_approve_discount || permissions.can_void}
          onApply={(type, value, reason) => {
            setOrderDiscount(type, value, reason);
            setDiscountDialogOpen(false);
          }}
          onClose={() => setDiscountDialogOpen(false)}
        />
      ) : cashDialogOpen ? (
        <CashDialog
          currency={currency}
          session={shiftQuery.data?.session ?? null}
          onClose={() => setCashDialogOpen(false)}
          onSuccess={() => {
            setCashDialogOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["shift"] });
          }}
        />
      ) : shiftDialog ? (
        <ShiftDialog
          mode={shiftDialog}
          currency={currency}
          session={shiftQuery.data?.session ?? null}
          closing={shiftQuery.data?.closing ?? null}
          previousClosingBalance={shiftQuery.data?.previous_closing_balance ?? 0}
          outletName={config?.outlet.name ?? "Outlet"}
          cashierName={config?.user.name ?? "-"}
          deviceName={session.device_uuid.slice(0, 8)}
          pendingCount={pendingQuery.data ?? 0}
          onClose={() => setShiftDialog(null)}
          onSuccess={() => {
            setShiftDialog(null);
            setOfflineBypass(false);
            setScreen("pre");
            void queryClient.invalidateQueries({ queryKey: ["shift"] });
            void queryClient.invalidateQueries({ queryKey: ["pendingOrders"] });
          }}
        />
      ) : paymentOpen && config ? (
        <PaymentDialog
          currency={config.currency}
          lines={cartLines}
          note={note}
          customerId={customerId}
          paymentMethods={config.payment_methods}
          holdOrderId={activeHoldId}
          orderDiscount={orderDiscount}
          orderDiscountReason={orderDiscountReason}
          onClose={() => setPaymentOpen(false)}
          onPaid={handlePaid}
        />
      ) : orderDetailId ? (
        <OrderDetailScreen
          orderId={orderDetailId}
          currency={currency}
          outletName={config?.outlet.name ?? "Outlet"}
          cashierName={config?.user.name ?? "-"}
          permissions={permissions}
          onBack={() => setOrderDetailId(null)}
        />
      ) : screen === "review" ? (
        <NeedsReviewScreen
          orders={reviewQuery.data ?? []}
          currency={currency}
          retryingIds={retryReviewMutation.isPending ? (retryReviewMutation.variables ?? []) : []}
          retryingAll={
            retryReviewMutation.isPending && (retryReviewMutation.variables?.length ?? 0) > 1
          }
          onOpenOrder={setOrderDetailId}
          onRetry={(orderId) => retryReviewMutation.mutate([orderId])}
          onRetryAll={() =>
            retryReviewMutation.mutate((reviewQuery.data ?? []).map((order) => order.id))
          }
        />
      ) : screen === "pre" ? (
        <PreOrderScreen
          currency={currency}
          online={status === "online"}
          previousClosingBalance={shiftQuery.data?.previous_closing_balance ?? 0}
          pendingCount={pendingQuery.data ?? 0}
          reviewCount={reviewQuery.data?.length ?? 0}
          onOpened={() => {
            setOfflineBypass(false);
            setScreen("pos");
            void queryClient.invalidateQueries({ queryKey: ["shift"] });
          }}
          onContinueOffline={() => {
            setOfflineBypass(true);
            setScreen("pos");
          }}
          onOpenReview={() => setScreen("review")}
          onOpenSettings={() => setScreen("settings")}
        />
      ) : screen === "settings" ? (
        <SettingsScreen
          deviceUuid={session.device_uuid}
          onForgetDevice={() => logoutMutation.mutate()}
        />
      ) : screen === "data" ? (
        <DataScreen currency={currency} />
      ) : screen === "orders" ? (
        <OrdersScreen
          search={orderSearch}
          currency={currency}
          onOpenOrder={setOrderDetailId}
          onResumeOrder={resumeHeld}
        />
      ) : (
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
            {taxIncomplete ? (
              <p className="banner" role="status">
                {strings.pos.taxDataIncomplete}
              </p>
            ) : null}
            {shiftQuery.isSuccess && shiftQuery.data?.status !== "open" ? (
              <p className="banner" role="status">
                {strings.pos.shiftClosedBanner}
              </p>
            ) : null}
            {pendingQuery.data && pendingQuery.data > 0 ? (
              <p className="banner" role="status">
                {strings.pos.pendingOrders(pendingQuery.data)}{" "}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => syncPendingMutation.mutate()}
                  disabled={syncPendingMutation.isPending}
                >
                  {syncPendingMutation.isPending ? strings.pos.syncing : strings.pos.syncOrders}
                </button>
              </p>
            ) : null}
            {syncPendingMutation.error ? (
              <p className="error-box" role="alert">
                {toApiError(syncPendingMutation.error).message}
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

            {productsQuery.isLoading ? (
              <p className="empty">{strings.pos.loadingProducts}</p>
            ) : null}
            {productsError ? (
              <p className="error-box" role="alert">
                {productsError.message} <code>{productsError.code}</code>
              </p>
            ) : null}
            {categories.length > 1 ? (
              <div className="category-tabs">
                <button
                  type="button"
                  className={categoryFilter === null ? "active" : ""}
                  onClick={() => setCategoryFilter(null)}
                >
                  {strings.pos.categoryAll}
                </button>
                {categories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    className={categoryFilter === category ? "active" : ""}
                    onClick={() => setCategoryFilter(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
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
            {scanNotice ? (
              <p className="error-box" role="status">
                {scanNotice}
              </p>
            ) : null}
            {filteredProducts.length > 0 ? (
              <ProductGrid products={filteredProducts} currency={currency} onAdd={addToCart} />
            ) : null}
          </section>

          <CartPanel
            currency={currency}
            customers={(customersQuery.data ?? []).filter((customer) => customer.active)}
            selectedCustomerId={customerId}
            onOpenCustomer={() => setCustomerDialogOpen(true)}
            heldOrders={heldQuery.data ?? []}
            activeHoldId={activeHoldId}
            holdPending={holdMutation.isPending}
            holdError={holdError}
            onHold={taxIncomplete ? undefined : holdCurrentCart}
            onResumeHeld={resumeHeld}
            onDiscardHeld={discardHeld}
            onClear={() => {
              setActiveHoldId(null);
              setHoldWarning(null);
            }}
            orderDiscountType={orderDiscountType}
            orderDiscountValue={orderDiscountValue}
            onOpenDiscount={() => setDiscountDialogOpen(true)}
            couponCode={couponCode}
            onOpenCoupons={
              (config?.coupons?.length ?? 0) > 0 ? () => setCouponDialogOpen(true) : undefined
            }
            checkoutDisabled={taxIncomplete}
            checkoutDisabledHint={taxIncomplete ? strings.pos.taxDataIncomplete : undefined}
            onCheckout={() => {
              if (config && !taxIncomplete) {
                setPaymentOpen(true);
              }
            }}
          />
        </main>
      )}
    </div>
  );
}
