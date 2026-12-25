"""Count only the serialized excerpt property, not model-specific framing."""
from collections import Counter
import json, sys
import tiktoken
enc = tiktoken.get_encoding("o200k_base")
totals = Counter()
for line in sys.stdin:
    row = json.loads(line)
    key = (row["method"], row["split"], row["limit"])
    totals[key] += len(enc.encode(row["input"]))
for key, n in totals.items():
    print(*key, n)
