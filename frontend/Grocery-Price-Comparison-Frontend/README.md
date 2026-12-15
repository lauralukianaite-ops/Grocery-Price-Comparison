# Grocery Price Comparison frontend

## Price discrepancy reports

Select the people icon next to an offer to see the last seven days of shopper reports. Each entry shows the price and the date and time in Vilnius. A zero count still opens the dialog so a shopper can submit the first report. Sample products have no report action.

- A catalogue card shows the count for the lowest displayed price after filtering. Open the product to see reports for other store chains.
- Basket rows use the matched product and store. For example, if the basket shows two cartons at €1.29 each, the dialog shows a basket price of €1.29. The row total stays €2.58. Selecting another store can change both the matched product and its reports.
- A shared or saved basket keeps its original unit prices. The report history is current when opened. Reports cover the whole chain, so a branch may have a different price.

Guests can read reports. To submit, sign in and enter the observed unit price from €0.01 to €1,000 with up to two decimal places. Both `1.65` and `1,65` work. Each account can report once per product and store chain per Vilnius calendar day. Signing in from a calculated basket returns to its shared result and reopens the offer.

If submission succeeds but the history fails to load, **Retry** reloads the list without submitting again. If the submission itself cannot be confirmed, check recent reports before trying again.

### Running the price report checks

Run these commands from `frontend/Grocery-Price-Comparison-Frontend` with a Node.js version supported by the project's Vite release.

```sh
npm ci
node --test tests/*.test.mjs
npx playwright install chromium
npm run test:price-reports
```

To use an installed Google Chrome instead of downloading Chromium, skip the install step and run the following in PowerShell.

```powershell
$env:PLAYWRIGHT_CHANNEL = "chrome"
npm run test:price-reports
```

The Playwright suite builds the app in memory, supplies a simulated account and intercepts network requests. It uses no live credentials or database. It covers public history, store filtering, mobile submission, error recovery, sign-in return and basket results. Real Auth0 redirects and database persistence require a separate check against a configured test environment.

## React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
