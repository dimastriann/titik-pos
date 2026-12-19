# Getting Started

![TitikPOS pairing screen with server URL and database settings](../assets/screenshots/pairing.png)

TitikPOS runs as a desktop or mobile Tauri application. The first launch asks for a one-time pairing code from Odoo.

## First launch

1. In Odoo, open **Point of Sale → Configuration → TitikPOS Devices**.
2. Create or select a device and generate a pairing code.
3. Open TitikPOS, enter the Odoo server URL if needed, then enter the pairing code.
   - **Database name** is optional and only needed on multi-database servers such as staging/dev. Leave it empty for a single-database server. Odoo must allow the name via `dbfilter`.
   - Press **Save** after changing the server or database name.
4. The device token is stored in the operating system keyring.
5. If the shift is closed, open a shift or continue offline.

## Home screen

- **Cashier** opens the product grid and cart.
- **Orders** opens local order history, holds, search, and sync status.
- **Review** shows orders rejected by Odoo and retry actions.
- **Data** shows daily reports, shift history, and CSV export for managers.
- The top-right menu opens customer display, sync, settings, cash in/out, shift actions, reports, and device logout.

## Offline behavior

The cached configuration, catalog, customers, coupons, and pending orders stay available without a network connection. When Odoo is reachable again, the outbox syncs automatically and can also be retried from the orders or review screens.

!!! note "Language"
    Use the **EN / ID** control in the top bar to switch the interface language. The selected language is remembered on the device.
