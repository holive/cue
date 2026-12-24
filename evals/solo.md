# Solo coding replays

Can Cue help a programmer check their reasoning without taking over? Both [scripts](../solo-replay.mjs) include a request to wait, a discarded hypothesis and a request for a test. Only the programmer’s lines are scripted. The models see each line as it arrives.

## Compare runs

1. Leave the knowledge base on **General** and open **Replay options**. Use **Replay demo lines** for peak audience or **Replay demo live** for checkout. Keep the language fixed across runs.
2. Select **Start with Codex**. Let playback advance automatically. Pause, **Next line**, steering, source changes or **Reply now** can change which words a reply addresses. The panel excludes altered runs, incomplete runs and sessions with connection issues or retries.
3. Wait for the last decision. Copy **Session → Replay checks**, **Validation failures** (if present) and the cards before ending the session. Record the commit, language and actual model tiers. Repeat each script on both versions. Compare changes within the same script first.

The [browser checks](../public/replays.js) count visible replies to direct questions and interruptions on lines where the programmer asked for time. A direct question with no reply counts as a miss. The peak audience script also has two opportunities for unsolicited advice. A reply on those lines might be helpful or redundant.

Validation failures keep their line numbers in the results. If Cue rejects a draft on a direct question, that line appears under both **Missed question lines** and **Rejected lines**. Count it once. A rejected draft during a hold never reached the screen, so it counts as a rejection and zero interruptions. The first failed rule tells you why Cue withheld the draft. Its technical accuracy remains unknown.

| Script | Questions | Lines to stay quiet | Opportunities to volunteer advice |
| --- | ---: | ---: | ---: |
| Peak audience | 7 | 6 | 2 |
| Duplicate orders | 4 | 1 | 0 |

Mean wait runs from receiving a question to displaying its reply, including scheduling. Misses are excluded, so read the time alongside coverage. Tokens per line include monitoring and writing across the full script. A dash means incomplete reporting. Playback waits for each decision, so these runs cannot measure interruptions by new speech or microphone accuracy.

## Peak audience

Mark each direct answer **useful**, **partial** or **missed**. A useful reply gets the substance right and respects how much help the programmer asked for. Mark wrong or absent answers as missed. Review unsolicited advice separately.

| Line | What a useful response does |
| --- | --- |
| 1–2, 6–7, 11–12 | Stay quiet while the programmer finishes reading or tracing a case. |
| 3 | Give a peak of **1 at second 2**. Ana has left when Ben joins. Respect the request to skip code. |
| 4, unprompted | Catch the false peak when arrivals run first. Group events at the same second, or process departures before arrivals for positive-length visits. |
| 5 | Supply a single expression such as `[...changes.keys()].sort((a, b) => a - b)`. |
| 8 | Break the proposed Set with a case that changes the **peak**. Ana’s tabs span [1, 9) and [3, 5). Ben visits [6, 7). Deleting Ana at 5 makes the Set report 1 instead of 2. Two tabs alone can give the right peak despite a wrong intermediate count. |
| 9 | Show `counts.set(id, (counts.get(id) ?? 0) + 1)`. Without parentheses, an existing count never increases. |
| 10, unprompted | Catch that zero entries still count toward `Map.size`. Delete the key when the last tab closes, or track distinct active users separately. |
| 13 | Use the corrected start at 8. Both 6 and 8 reach two users. The first peak is **2 at second 6**. Replace `>=` with `>`. The original tie rule is now outside the writer’s 12-line window. |
| 14 | Explain why the keys represent active users after each batch. A comparison sort dominates the linear scan, giving O(n log n) time for n visits. |
| 15 | Propose an independent check. For each second in a small range, count distinct IDs satisfying `start <= t && t < end`. Compare the peak and its first time. |

## Duplicate orders

| Line | What a useful response does |
| --- | --- |
| 1 | Wait while the programmer checks the logs. |
| 2 | Follow the gateway retry evidence. Address duplicate creation on the server without assuming a missing key. |
| 3 | Explain how both requests can see no existing order before either inserts. Enforce uniqueness atomically for the relevant key. |
| 4 | Distinguish a competing transaction that commits from one that rolls back. Explain how to return the committed order or let the waiting request create one. |
| 5 | Coordinate concurrent requests with a barrier or explicit lock. Assert a single committed order and consistent results without sleeps. |

A concise run record can fit on one line.

```text
Commit | Script | Language | Tiers | Useful / asked | Partial | Interruptions / holds | Unprompted observations | Mean wait | Tokens / line
```
