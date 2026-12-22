# Fate exam - December 22, 2026, 4 PM ET

**Failed. Fate stays off.** The candidate gave 101 warnings on 110 fresh coins. Of those warnings, 78 were right and 23 were false. Of the 95 coins that lost half their value within a measured 24-hour window, 77 had a timely warning and 18 were missed. A coin can trigger more than one warning.

## Why it failed

Fate caught six more falling coins than the simple model and gave seven more false alarms. Its probability errors were smaller on average, but the 95% interval for the improvement over the simple model included zero. The verified subset also missed the calibration cutoff. No pass criteria or alert thresholds changed after the exam.

| 24-hour forecast on 110 fresh coins | Brier (lower is better) | Mean forecast | Calibration error (lower is better) | Correct warnings | False warnings | Coins missed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fate | 0.1479 | 34.7% | 4.62 pp | 78 | 23 | 18 |
| Simple logistic model | 0.1549 | 33.4% | 6.02 pp | 72 | 16 | 24 |
| Always the earlier average | 0.2160 | 37.3% | 7.11 pp | 0 | 0 | 95 |

The event happened in 30.2% of 7,731 eligible half-hour observations. The outcome was a subsequent 15-minute close at or below half the current close within 24 hours. The Brier score averages squared probability errors. Calibration error averages absolute differences between forecast and observed rates across bins, weighted by bin size. For example, in 1,102 observations with forecasts from 50% to under 70%, Fate averaged 58.6% and the actual rate was 42.2%.

All three forecasts used the same 56% warning threshold and reset below 28%. A correct warning requires a halving within its own horizon. Only one correct warning per coin counts toward coverage. Repeated observations overlap, so the audit resampled whole coins 10,000 times for paired 95% intervals.

| Frozen 24-hour test | Fresh coins | Verified subset | Required in both |
| --- | ---: | ---: | --- |
| Coins / observations | 110 / 7,731 | 104 / 5,668 | Earlier coins excluded |
| Fate Brier | 0.1479 | 0.1936 | Lower than both controls |
| Improvement over simple | -0.0035 to +0.0180 | -0.0097 to +0.0156 | Entire interval above zero |
| Improvement over average | +0.0387 to +0.0969 | +0.0187 to +0.0859 | Entire interval above zero |
| Calibration error | 4.620 pp | 5.025 pp | At most 5 pp |
| Correct warnings | 78/101 (77.2%) | 78/99 (78.8%) | At least 15 warnings and 70% correct |
| Coins warned / fell | 77/95 | 77/93 | Descriptive |

No training or tuning outcome crossed the time boundary. Python and TypeScript agreed to within 2.23e-16 on the 111,716 stored feature vectors. No weights were exported to the site.

## Data and model

The scheduled job ran once from 4:00:10 to 4:02:45 PM ET. There were 2,991 charts at startup. The eligible table had 846 coins and 111,716 observations. Of 628 random coins ordered by birth, 345 were assigned to teaching, 126 to tuning, and the newest 157 to the exam. Another 218 picked coins were eligible only for teaching. The audit excluded 42 earlier exam coins and five more coins present in the earlier dataset. The verified check retained only fresh coins outside the picked archive whose recorded pump.fun graduation matched the draw within five minutes.

The candidate used 200 gradient-boosted trees with up to 16 leaves each, 24 market features and a logistic calibration fitted to predictions on held-out random coins. There were 55,651 teaching and 5,865 tuning observations for 24 hours. The final fit used both groups. The controls were a calibrated logistic regression and a weighted earlier event rate. Current wallet reports were excluded from the forecast. Sampling, eligibility cutoffs, estimated supply and uneven trading histories limit how broadly these results apply.

| Other horizons on 110 fresh coins | Fate Brier | Simple | Average | Correct warnings | Coins missed |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 hour | 0.0167 | 0.0170 | 0.0185 | No alarm fitted | - |
| 6 hours | 0.0697 | 0.0714 | 0.0915 | 54/91 | 37 of 88 |

Neither shorter horizon clearly beat the simple model.

## Trades and causes

All 2,776 trade lookups finished. The separate input comparison excluded exam coins. It used three shuffles of five coin-level folds, with picked coins used only for training. On 874 eligible 24-hour observations from 94 random coins, trades moved Brier from 0.1782 to 0.1729. The 95% improvement interval was -0.0036 to +0.0158. SOL scored 0.1818 and creator inputs 0.1820. At six hours, trades moved Brier from 0.1333 to 0.1322 on 899 observations from 98 random coins, also inconclusive. No inputs were added.

The cause script reviewed 643 coins and found 542 collapses, of which 259 remained unknown. The separate cause model had enough cases for organic and grouped coordinated/whale selling. Developer and liquidity removal lacked enough evidence. No liquidity pulls were proven. Among collapses, the cause-only log loss was 0.679 against 0.884 for the baseline, but the improvement interval crossed zero (-0.026 to +0.383). This was an exploratory result on the scheduled split. Some trade histories were incomplete, and seller patterns cannot establish intent. No cause predictor was enabled.

The ignored local archive `.harvest/fate-20261222-1600/` preserves the fitted models, prior and current coin lists, exam output, trade comparison, training log and moment table. The current list covers all 846 coins and can be used to exclude them from a future fresh exam.
