# Token Launch Radar (`radar-2.0`)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) [![rank](https://make.fun/badge/token-radar-01/cowcool-niushuai/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) [![reward](https://make.fun/badge/token-radar-01/cowcool-niushuai/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline-first pre-token protocol valuation and farming radar built for the [Build the best token launch radar](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) competition on [make.fun](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01).

## Features

- **Full Watchlist & Early Radar Coverage**: Covers 100% of the snapshot's watchlist (`>= $50M` TVL) plus early pre-token protocols below the floor, while keeping live-token protocols strictly separate as benchmarks.
- **Empirical Category Valuation Model**: Calibrates category `Mcap / TVL` multiples directly from live-token peers in `snapshot.json` via Bayesian shrinkage, combined with 7-day TVL momentum, protocol maturity (`age_days`), and multi-chain breadth.
- **Chain-Aware Farm Plans**: Generates 5 concrete, cost- and time-bounded farming steps tailored to each protocol's category and primary chain gas profile.
- **Zero-Network Offline Dashboard**: Self-contained HTML/CSS/JS terminal UI (`< 30 KB` total) with search, scope/category/chain filters, sortable columns, live-token peer benchmarks, and a per-protocol detail drawer.

## Run Locally

```bash
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Outputs `board.json`, `data.js`, `dashboard/`, `screenshots/`, and deterministic `dossier.json` to `MAKEFUN_OUTPUT_DIR`.

## License

MIT
