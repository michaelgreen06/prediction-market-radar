# Market Radar

A no-dependency Node.js dashboard showing five large prediction-market brand families and up to five active markets on each, ordered by each platform's reported 24-hour volume. The five were selected from DeFiLlama's 24-hour prediction-volume ranking on December 9, 2026 (UTC), counting Polymarket US and International as one brand: Kalshi, Polymarket, Predict.fun, OPINION, and Hyperliquid Outcomes. This is a snapshot, **not an automatically rotating platform ranking**. The Polymarket market feed displays International markets only, because the US venue's public listings do not expose a comparable sortable 24-hour volume field. Volume units and methods are not interchangeable: Kalshi reports contract count; Hyperliquid reports both-side USDC outcome notional grouped into questions; the others report USD-denominated volume. Read-only; does not facilitate trading.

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
