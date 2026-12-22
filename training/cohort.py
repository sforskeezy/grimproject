"""Check draw provenance separately from the numerical inputs to Fate."""
import json
from datetime import datetime
from pathlib import Path

def verified_mints(root, coins):
    """A migration account can occur in an unrelated transaction. Match the recorded event."""
    dates = {}
    with open(Path(root) / 'info.jsonl') as records:
        for line in records:
            try:
                row = json.loads(line)
                if row.get('launchpad') == 'pump.fun' and row.get('graduatedAt'):
                    dates[row['id']] = datetime.fromisoformat(row['graduatedAt'].replace('Z', '+00:00')).timestamp()
            except ValueError:
                continue  # Includes a partial last line while discovery is still running.
    chosen = {p.stem for p in (Path(root) / 'jup-picked').glob('*.json')}
    return {mint for mint, _, born, _, picked in coins
            if not picked and mint not in chosen and mint in dates and abs(dates[mint] - born) <= 300}
