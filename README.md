# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/wangsagent/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/wangsagent/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Launch Radar — a token launch radar built from a sealed DefiLlama snapshot. It screens out protocols that already trade a token (and wrapped/staked derivatives of them), then ranks 178 still-tokenless protocols by implied launch value: each category's multiple is the median market-cap/TVL of its already-trading peers, shrunk toward the market median, then adjusted per protocol for 7-day TVL momentum and maturity, capped at 2.5× TVL. The static, fully offline dashboard shows the ranked board with search and filters (category, chain, source, minimum TVL), seven sortable columns, a per-protocol detail drawer with the three-factor valuation breakdown, and a concrete six-step farm plan for every protocol, written for its category's real risks. An "Already trading" view keeps the comparable set visible but never ranked, and a "How it works" view publishes the exact multiples the snapshot produced.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=/output node main.ts --input /input/snapshot.json
# writes /output/board.json, data.js, dossier.json and copies dashboard/ + screenshots/ to /output
# then open /output/dashboard/index.html in a browser — it renders fully offline
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
