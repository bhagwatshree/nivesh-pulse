# Evaluation fixtures

Synthetic data for the paper-trading evaluation tests and dry runs (spec 003). Nothing here is a real price,
headline, token or account detail. The files are Upstox-shaped responses so the same parsers read them.

| File | What it is |
|---|---|
| `candles-normal.json` | 75 five-minute bars, 09:15 to 15:25 on 2026-12-02, drifting 3000 to 3060; never near a 2% stop |
| `candles-stop.json` | the bar at 11:45 trades through a stop at 2942.94 but opens above it |
| `candles-gap.json` | the bar at 10:55 opens at 2900, already below the stop |
| `candles-short.json` | data ends at 14:10 (a short or incomplete session) |
| `candles-index.json` | Nifty 50 index for the normal day, 25000 to 25100 |
| `candles-empty.json` | a holiday: no candles at all |
| `news.json` | three instruments: a current negative headline, a benign one with an extra field, an old negative one |

If a test needs another shape, add or edit a file here and keep it synthetic.
