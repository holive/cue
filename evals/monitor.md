# When should Cue answer?

Run from the repository root with the same ChatGPT login and Codex CLI (0.179.0 or 0.180.0) as Cue. The client performs its usual startup model checks. Only GPT-6.2 Sol at low effort receives inference requests. No browser, microphone, writer, knowledge files or live conversations are involved.

```sh
npm run eval:monitor -- --dry-run
npm run eval:monitor -- --case peak-8 --lang en --repeat 3
npm run eval:monitor
```

The first command checks the plan offline. The second makes 12 calls for the missed question about overlapping tabs. The last runs 40 inputs across four variants, totaling 160 sequential calls. At three seconds per call that takes about eight minutes. Live runs use subscription quota. Choose one command for the scope you need. Use `--lang pt` or `--lang en` to restrict the language. Repeat a full run with `--repeat 3` for 480 calls.

The app uses B plus an instruction to classify without solving the problem. The four comparison prompts remain unchanged.

## What changes

| Variant | Experiment |
| --- | --- |
| A | Original Solo monitor before the precedence rule |
| B | Same input and decision options with an explicit precedence rule for new requests and pauses |
| C | Split the recent window into history and newSpeech. Keep the original decision options |
| D | Same as C during normal speech. During a hold, ask only whether to remain paused or respond at a chosen effort |

D restricts choices during holds, so it cannot dismiss a hypothesis there. Compare D with C on held cases. Outside a hold their prompts are identical and differences reflect run variation.

[Cases](monitor-cases.mjs) pair 20 scenarios in two languages. They include fixed snapshots from the peak audience and duplicate orders replays and new examples. Each starts from its specified hold state, up to five speech segments and fixed memory. The model never receives case names, expected behavior, variant names or later speech. Snapshots isolate decisions and do not reconstruct the exact memory of a previous live session. First position rotates across cases and rounds.

## Read the results

Each run prints a summary and saves it under `.local/monitor/<timestamp>/summary.txt`. Paste that summary to compare variants. The adjacent `run.json` records inputs, labels, model and prompts. Each completed call appends to `results.jsonl`, including raw decision, hold state before and after, predicted generation, duration and reported tokens. An interruption or failure leaves partial results. No automatic retries or simulated fallback.

- **right** counts correct start/skip decisions after the Solo gate. **FP** means an unwanted generation. **FN** means a missed request. No answer text is generated or graded.
- **directMiss** counts requests classified as anything other than respond. An invite can still generate during normal speech, but a hold blocks it.
- **stateErr** counts incorrect final pause states. A hold must remain active for a hold case. An ask or quiet case must end unpaused. These errors can overlap FP or FN.
- **heldAsk** measures requests that started generation while previously paused. **unstable** counts repeated inputs whose start/skip result varied, divided by all repeated inputs. A dash means no denominator.
- **meanMs** and **p95Ms** cover the monitor call including ephemeral thread setup. **tokens** sums available reports only. Compare totals with equal report counts.

Look first for fewer missed requests during holds without more interruptions. Check exceptions in both languages, then compare consistency, time and tokens. Use a full Solo replay to confirm behavior with changing memory and actual generated replies before adopting a candidate.
