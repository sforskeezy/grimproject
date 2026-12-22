# GRIM

The site uses React, TypeScript, esbuild, local fonts, GSAP, shadcn/ui components, a Cloudflare Worker and D1. No wallet or trading access is involved.

## Development

Use Node 24 with npm. Run `npm ci`, `npm test`, `npm run build` and `node test-worker.mjs`. The Worker embeds the compiled client and static assets. `npm run dev` uses that build with a disposable SQLite database and runs the same collector on startup. For future schema changes, edit db/schema.ts, then run `npm run db:generate`. Keep all previous migration files intact.

## Model and data

The collector uses DEX Screener’s public API for recent profiles and boosts, then queries up to 30 Solana mints for pair data. It rejects incomplete records and pairs under an hour old, requires at least three trades in the 55-minute feature window, and excludes repeated mints within an hour. Capture time indicates when GRIM received a response. A complete checkpoint is stored as a single row with the original observations, predictions, weights, hits and lifetime sample count.

GRIM uses trade counts, buy share, volume, average trade size and relative activity over three intervals ending five minutes before capture. The final five minutes are withheld from every input. Fewer than ten buys in those five minutes counts as quiet. The model scores a replay of past trading activity, with each forecast recorded before learning that outcome. This is a selected sample, and scores do not establish performance on future trades or measure token safety.

The 1,024-byte download contains native-endian 32-bit floats. Each of the first sixteen groups contains fourteen weights and one bias. The final sixteen weights connect the hidden layer to the sigmoid output.

The interactive lab trains an independent model on sets of up to eight pairs and saves up to 512 rounds in this browser. It can use labeled saved snapshots when the feed fails. The server never trains on this fallback or user-entered results. Reset only affects the browser model.

## Shared training

The scheduled job uses the linked private Site’s service access. Send a bodyless POST to /api/collect with X-Grim-Task set to collect. The server selects the data source. GET /api/model returns the persisted model for verification. Each UTC hour accepts one checkpoint. A failure keeps the previous checkpoint intact. Recheck service authorization before changing the audience. Keep credentials out of the source and logs.

DEX icons in public/dex are from DEX Screener's exchange asset directory. Token images load from its CMS with initials as a fallback. The temporary address in src/address.ts deliberately cannot be used as a Solana mint. Replace it and its placeholder labels in src/brand.tsx only once the launch address is verified.

## Lifetime tracking

The private Site runs a separate lifetime collector. POST /api/watch with X-Grim-Task set to watch and an empty body. GET /api/watch returns state counts, recent mints and the most recent successful sweep. Retry a temporary failure once. The hourly task uses Sites service access. The same operation runs once per minute when the page is visible. Duplicate minute checks share one sweep. The replay endpoints above remain independent.

Discovery samples DEX Screener profiles and boosts, GeckoTerminal new Solana pools and recent replay mints. Batch checks revisit up to 600 due mints and 90 candidates in oldest-due order. Candidates expire after six hours. POST /api/scan?mint=... uses the same header and fetches a specific market and optional mainnet authority and concentration data. The highest-liquidity base-token market supplies the quote. This is sampled observation, not an exhaustive launch or trade stream. No paid provider or wallet is connected.

The first reported marketCap of at least USD 20,000 starts a record. FDV is excluded. The observed high, liquidity, price decline, volume and buy/sell counts are retained by mint. Critical means 80% down. At 95% down with no more than 5 buys and $250 hourly volume, a 24h confirmation timer begins. A gap above 150 minutes breaks continuity. Confirmed names are rechecked for recovery (20% of peak with at least 10 buys and $500 hourly volume sustained one hour). The most recent 240 observations feed the chart.

Conditional Kaplan-Meier estimates use up to 100 nearest entry-feature neighbours among 3,000 recent mints. Follow-up is censored at the first long gap and includes a 24h confirmation allowance. A time split compares the mean of 1/6/24h squared errors with the overall survival curve before display. This is an experimental filter, not proof of calibration. Event time is the first observation of a later-confirmed collapse. Patterns describe recorded activity, not intent. Run node test-watch.mjs after building.

If the hosted feed is unavailable, the private owner task can fetch the same public DEX Screener data independently. The task can POST /api/watch?backup=queue and POST /api/watch?backup=quotes with X-Grim-Task set to watch. The latter accepts a fresh JSON relay with at (UTC ms), mints (up to 800) and pairs (raw DEX responses), never labels or weights. Do not forward service credentials to any upstream. Browser relays are forbidden. This endpoint trusts the private Site boundary and the job to supply authentic feed data. Remove or separately authenticate this capability before sharing the site.

## Wallet check

`worker/vet.ts` asks RugCheck who holds a coin before a record is opened, and stores the report in the `vets` table. For a new coin, a failed check at or above $20K starts a private training record. These rows use the existing scheduler with status `Training`, normally every 15 minutes, and store `trainingOnly` observations including USD price when available. They stay out of public lifetimes, counts and history. A permanent failure is eligible for recheck after a week, any other after an hour. Unchecked new coins wait. A later pass at or above $20K starts a new public lifetime and peak. For existing public lifetimes, a soft failure preserves the record, peak and history. Only a hard wallet failure hides it. The rules are in `judge()`. Apply `drizzle/0002_nifty_maestro.sql` and `drizzle/0003_wallet_checks.sql` to the live database before deploying.

## Graveyard

The first view shows the month's biggest fallen coins from `src/fallen.json`. It is a saved list, made with `python3 training/fallen.py`, so run that again each month. The other views show coins GRIM followed himself. The stones are rendered with `art/stones.py`.

## Fate (in training, not live)

Fate estimates whether a coin will lose half its value. `src/fate.ts` holds the inputs and is shared by training and the site. `src/fate-fit.json` is an empty placeholder, and while it is empty the site shows no odds and no warnings.

The scripts in `training/` draw pump.fun graduations (`draw.py`), read trades around each collapse (`evidence.py`), check pool withdrawals (`liquidity.py`) and name causes only where evidence supports them (`causes.py`). Future draws require a matched pool creation. Downloads go to `.harvest/`, which is not in the repository. The Jupiter chart and trade addresses are undocumented and can change.

The [4 PM benchmark](training/FATE-4PM.md) failed. With that local benchmark present, `training/run.sh` uses the [new exam procedure](training/NEXT-EXAM.md) and the separate calibration candidate. It excludes the 846 prior coins, freezes the selected cohort and evaluates the candidate without changing the site. The original labelling and training path is retained for projects without the frozen benchmark.

## Monthly view

`src/month.json` holds 30 daily closes per pool, condensed from the hourly archive with `node training/month.mjs`. GET /api/month brings up to two pools forward per call and stores their daily candles in the `months` table. It returns the newest 30 complete UTC days that at least three quarters of the pools cover, and the saved month otherwise. The six-hour risk model is not retrained by this.

## GRIM himself

GRIM is a Blender model written in Python. To change him, edit `art/grim.py`, then render and pack both looks:

```sh
blender -b -P art/grim.py -- /tmp/winter --winter
blender -b -P art/grim.py -- /tmp/everyday
python3 art/pack.py /tmp/winter /tmp/everyday
```

If a render stops early, run it again with `--resume`.

The docs page has its own picture. Render it with `--scholar`, save it as `public/grim-scholar.webp` (`-snow` with `--winter`), and copy the printed eye positions into `src/scholar.tsx`.
