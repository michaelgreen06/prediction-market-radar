# Market Radar

A no-dependency Node.js dashboard showing five large prediction-market brand families and up to five **events/questions** on each, ordered by aggregated 24-hour outcome volume. Expand an event to inspect its constituent outcomes; native venue event/question identifiers prevent accidental grouping of unrelated predictions. Kalshi sums active contract counts, Polymarket International sums its event's individual outcome-market 24h volumes (the event-level API total can lag), Hyperliquid sums named outcome-side USDC notional, and OPINION sums per-child 24h volumes (its parent metric was observed at twice the child sum). These totals measure trading activity, not unique traders or money at risk. Similar events across venues are not summed until settlement rules and volume units can be reconciled.

The five platforms were selected from DeFiLlama's 24-hour prediction-volume ranking on December 9, 2026 (UTC), counting Polymarket US and International as one brand: Kalshi, Polymarket, Predict.fun, OPINION, and Hyperliquid Outcomes. This is a snapshot, **not an automatically rotating platform ranking**. The Polymarket feed displays International markets only. Read-only; does not facilitate trading. `sources.html` documents additional venues including Robinhood and Coinbase and explains their current API/access limitations.

## Run

```bash
npm test
npm start
# visit http://localhost:3000
# alternatively, npm run build produces a GitHub Pages-compatible dist/
```

Requires Node.js 22+. Set `PORT` to change the listening port. The server listens on `0.0.0.0`; put it behind HTTPS and access controls appropriate to your environment when deploying. No database or browser API credentials required for the four anonymous feeds.

Predict.fun requires a mainnet API key for **all** requests, including public market data. Supply it securely as `PREDICT_API_KEY` on the server or as a GitHub Actions repository secret (never in the browser, repo, or chat). `OPINION_API_KEY` is optional while its public market endpoint accepts anonymous calls. Until a Predict.fun key is present, its card says “API key required” rather than displaying invented data. Trigger a new workflow run after adding the secret.

GitHub Pages hosts only static assets, so the workflow builds a market snapshot and publishes the resulting `dist/` artifact on every push, manual dispatch, and at :17 and :47 UTC each hour. GitHub's scheduled runs can be delayed; the browser reloads the JSON once a minute and marks venue data older than 90 minutes stale. A snapshot build fails closed rather than publishing fewer than four live feeds. The local Node server remains an optional development path and refreshes independently every 10 minutes. Kalshi's full pagination of open non-parlay markets can take several minutes and is rate-limit sensitive.

Source API documentation is linked from each card. The platform-selection source is https://defillama.com/protocols/prediction-market (the same categories and 24h volume are exposed at https://api.llama.fi/overview/dexs). This is an informational dashboard, not an assessment of trading eligibility. Do not equate contract counts, outcome notional, and USD turnover.
