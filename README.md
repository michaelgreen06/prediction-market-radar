# Market Radar

A no-dependency Node.js dashboard showing five selected prediction platforms and up to five active markets on each, ordered by each platform's reported 24-hour volume. **These venues are not claimed to be the global five largest by a common volume measure.** Volume units are not interchangeable: Kalshi reports contract count, Manifold reports play-money MANA, and other feeds report their own USD-denominated volume. Read-only; does not facilitate trading.

## Run

```bash
npm test
npm start
# visit http://localhost:3000
```

Requires Node.js 22+. Set `PORT` to change the listening port. The server listens on `0.0.0.0`; put it behind HTTPS and access controls appropriate to your environment when deploying. No database or browser API credentials required for the four anonymous feeds.

Predict.fun requires a mainnet API key for **all** requests, including public market data. Supply it securely as `PREDICT_API_KEY` in the server's environment (never in the browser, repo, or chat). `OPINION_API_KEY` is optional while its public market endpoint accepts anonymous calls. Until a Predict.fun key is present, its card says “API key required” rather than displaying invented data. After adding a key, restart the server. A deployed instance also needs a persistent process; no deployment has been configured.

Feeds refresh every 10 minutes, independently; Kalshi's complete pagination of open non-parlay markets can take several minutes and is rate-limit sensitive. While it scans, other feeds render immediately. If a refresh fails, the last successful result stays visible with a stale indicator; a feed that has never succeeded shows unavailable. The browser checks for updates every 12 seconds.

Source API documentation is linked from each card. This is an informational dashboard, not a global platform-volume league table or an assessment of trading eligibility. Volume and quoted prices are platform-reported; do not equate contract counts or MANA with USD.
