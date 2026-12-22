# Fate after the 4 PM exam

Fate remains off. The site still has an empty tree list. The 4 PM result stands and its [report](FATE-4PM.md) is unchanged. All benchmark files are in the ignored local directory `.harvest/fate-20261222-1600/`.

## Which coins failed the graduation check?

The original collector counted how often each mint appeared in a transaction's post-trade balances. That could select an unrelated token. A signature involving the graduation authority could even be a repeat migration without a new pool.

To reproduce the historical screen, use the metadata that had arrived by the time of the draw. For the first 6,866 lookups at 4:08 PM ET, 1,012 had no matching pump.fun graduation date and 483 differed by over five minutes. The counts change as later batches deliver token metadata. A lookup is a transaction and several transactions can map to one mint.

The table uses the exact 846 frozen mint IDs and recorded start times, with metadata available at 4:00:10 PM ET.

| Source | Coins | No graduation date | Over five minutes apart | Flagged |
| --- | ---: | ---: | ---: | ---: |
| Random, teaching | 345 | 28 | 40 | 68 |
| Random, tuning | 126 | 6 | 8 | 14 |
| Random, exam | 157 | 8 | 4 | 12 |
| All random | 628 | 42 | 52 | 94 |
| Hand-picked teaching | 218 | 101 | 78 | 179 |
| All sources | 846 | 143 | 130 | 273 |

Only the 628 random coins came through the affected lookup. The 179 picked flags describe a different sampling process and cannot establish a transaction selection error. No records were removed from the benchmark. The original trees and the baseline controls retain their historical training population, including the flagged observations.

I inspected 96 original transaction receipts for the 94 flagged random coins. In 74 cases the base mint belonged to a different token. In 20 cases the transaction logs said the bonding curve had already migrated. One coin had three such transactions. This is a confirmed count for the flagged records only. The other 534 date matches have not all been independently audited on-chain. The original assignments and decoded events are retained in `.harvest/fate-next/draw-audit.json`.

| Random split | Different mint | Repeat migration |
| --- | ---: | ---: |
| Teaching | 53 | 15 |
| Tuning | 12 | 2 |
| Exam | 9 | 3 |

### Verifying a graduation

The decoder follows the [Pump program definition](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json) and [PumpSwap program definition](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump_amm.json). It checks a successful finalized transaction, signature, timestamp, program, authority, and the exact `migrate` or `migrate_v2` instruction. The base mint must agree with a child create_pool invocation for the same pool, quote mint, LP mint and vaults. Ambiguous calls, no-ops and unrelated transfers are rejected.

The original running process keeps its legacy files. A future draw writes `drawn-verified.jsonl` and `jup-verified/` separately. No legacy mint guess can qualify for the next exam without rechecking its transaction. Run `training/graduation.py` for the date screen and `training/audit_draw.py` for the transaction audit.

## Calibration candidate

The frozen model uses 200 trees. The refit reproduced its first tree and both original calibration parameters from the development data before making any change. Teaching used 55,651 observations and tuning used 5,865. Outcomes were cut off at the next split using the candle's close time. Rows belonging to the 157 exam coins were skipped before outcome decoding.

Each calibration forecast came from a fold that excluded the entire coin. Picked coins only taught trees. The new logistic calibration used 21,126 observations across 360 date-matched random coins, weighted equally per observation to match the reported Brier metric. Unlike the former calibration, a short history or a sparse-holder sampling weight cannot multiply a single observation's influence on the fitted mapping.

The intercept and slope changed from (0.18635, 0.95415) to (-0.13970, 0.74614). The smaller slope makes forecasts less extreme. The existing trees, 56% alarm and 28% reset are unchanged. Python and TypeScript agreed to within 1.12e-16 across 189 synthetic forecasts. This checks implementation only. The candidate has no new exam score.

## Next exam

After the ongoing collection completes, the next invocation of `training/run.sh` uses the local frozen candidate and controls. It no longer retrains the benchmark before testing. The separate preparation and grading stages are in `training/next_exam.py`.

1. Exclude all 846 coins in the benchmark manifest and the entire picked archive. Keep one eligible chart per mint. Select the newest quarter of the remaining random coins, never moving the date earlier than the original exam boundary.
2. Recheck every selected migration on-chain. Save accepted and rejected records explicitly. Unavailable transactions prevent finalizing the manifest. Never replace rejected coins based on outcomes.
3. Score the fixed 24-hour model and controls once on the new on-chain cohort and again on the subset with matching graduation dates. The output lives under `.harvest/fate-next/`. Grading never exports to the site.
4. The original scoring functions apply to both groups. Require a positive lower bound on the 95% paired Brier improvement against each control, at most five percentage points of weighted calibration error, at least 15 warnings and at least 70% correct. Resample full coin histories. If either group fails, keep Fate off.

## Liquidity evidence

The public [Solana signature history](https://solana.com/docs/rpc/http/getsignaturesforaddress) and [finalized transactions](https://solana.com/docs/rpc/http/gettransaction) are cached under `.harvest/lp/`. Wallet reports supply pool addresses only. The collector uses date-matched development coins and skips the frozen exam.

A qualifying withdrawal must name the right PumpSwap pool, tracked token on either side and LP mint, burn the specified LP amount and transfer both assets out of their respective vaults. Each transfer must reconcile with the actual pre/post balance change. A large pull requires at least half of each reserve removed during the worst 15-minute bar, with the pool also present in the observed trades. Attributing the collapse to liquidity removal additionally requires that the event fall in the measured three-minute break. The classifier rechecks the raw receipt. A withdrawal cannot establish malicious intent.

This check covers PumpSwap only. Incomplete history, missing transaction details or a reserve change without matching instructions provide no proof of removal. A lack of proof cannot be used to infer that a pool was safe.

### Findings from the development sample

The collector checked 326 pools for 322 coins and examined all 71 identified collapse-window transactions. Histories reached back to the peak for 294 pools. For the other 32, the recorded signatures did not establish coverage all the way to that time. It verified 11 withdrawals across three coins. Ten withdrew under 0.03% each. One met the large-pull threshold.

In [this SNOWBALLZ transaction](https://explorer.solana.com/tx/2Xos3T7NXVU2MRr91KyphPTSkSbziPq5giwAXwtHQT1gzo7HUW3q5b8i5UJ8nFso8Faqz8zYVuJQnWe9PVUdutRo) at slot 474545604, the pool held 198,864,626,226 raw wrapped SOL units and 104,330,868,716,345 raw token units before the withdrawal. Only 5 and 2,347 raw units remained. This was one of two observed pools. It happened 352 seconds after the start of the measured break, so the coin's cause remains unknown. The receipt proves a withdrawal only. It does not establish the actor's intent or the cause of the price move.
