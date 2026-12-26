# Marketplace Margin Lab

Local-first web and CLI tool to screen Walmart Marketplace (WFS) SKUs before you buy inventory.
No scraping. No bots. No server. You supply every input.

All forecasts are estimates from your assumptions. No orders, sales or profit are guaranteed.

## Run

Requires Node 22 or newer.

```bash
npm install
npm run dev                             # http://127.0.0.1:3000
npm run cli -- sample_skus.csv --ack    # writes reports/report.csv and report.json
npm test
npm run typecheck
npm run build                           # static site in out/
```

CLI flags: `--ack`, `--out <dir>`, `--start-month 1-12`, `--target-roi 20`.

## Formulas

| Item | Rule |
|---|---|
| Landed cost | wholesale + inbound + prep + packaging |
| Return reserve | return rate x (price - referral + WFS fee - recovery % x landed cost) |
| Net profit | price - referral - WFS - storage - return reserve - landed cost |
| Margin | net profit / price |
| ROI | net profit / landed cost |
| Risk-adjusted ROI | ROI - abs(ROI) x risk score / 100 |

Risk points: missing invoice 30, IP check not done 15, gated without approval 30 (10 with approval),
returns 10%+ 20 (5%+ 10), more than 10 sellers 15 (more than 5: 8), zero velocity 20, hazmat 5,
10% price drop causes a loss 10. Score caps at 100. These weights are a judgment call, not a Walmart standard.

Result order: Pass (no profit), Hold (compliance blocker), Review (below target ROI, score 30+,
zero velocity, or loss after a 10% drop), Buy candidate.

## Fee sources

Read through search excerpts on 2026-12-26. The pages did not load directly from the build environment.

- [Referral fee schedule](https://marketplacelearn.walmart.com/guides/Getting%20started/Onboarding/Referral-fee-schedule-for-contract-categories)
- [Marketplace pricing](https://marketplace.walmart.com/pricing/)
- [WFS fees](https://marketplacelearn.walmart.com/guides/Walmart%20Fulfillment%20Services%20(WFS)/WFS%20basics/WFS-fees)
- [WFS pricing](https://marketplace.walmart.com/walmart-fulfillment-services-pricing/)
- [Shipping and fulfillment policy](https://marketplacelearn.walmart.com/guides/Policies%20&%20standards/Shipping%20&%20fulfillment/Shipping-and-fulfillment-policy)
- [Resold program](https://marketplacelearn.walmart.com/guides/Item%20setup/Resold/resold-program-overview)

Edit `lib/fees.ts` when Walmart changes a rate.

## Verify before you buy

- Apparel and Grocery price tiers: two Walmart schedule pages disagree.
- The 31 to 50 lb WFS base fee is lower than the 21 to 30 lb base in the published table.
- Large oversize: the tool bills at least 90 lb. Check this reading of the rule.
- Referral refund on returns is assumed.
- Promotions and new-seller discounts are not applied.
- Long-term storage (over 365 days) is not modeled. The simulator runs 6 months.
