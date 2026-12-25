# First-line decision checks

**Keep Step 4 as the default.** Neither timely coverage nor matched content preference improved. The trial also exceeded the length guard.

The experiment changes two prompts for automatic Conversation. The monitor weighs consequence and urgency separately from routing difficulty. It can wait while speakers resolve a point or recognize a distinct risk after an answer. The writer tests the next choice against the evidence and puts the decisive result or question in the visible body. It can still decline to publish. No extra task, detail generation, tools or saved meeting state.

Use `CUE_DECISION_CHECKS=1 npm start` to try this in Conversation. Restart without that variable to return to the regular prompts. Solo, Reply now, review, on-demand expansion, title deduplication, evidence validation, model fallback and the [architecture benchmark](../conversation/README.md) retain their original paths.

## Method

[Protocol and adoption gates](protocol.md) · [Inputs and targets](cases.json) · [All outputs](run.jsonl) · [Masked ratings](ratings.json) · [Key](key.json)

One paired pass on 25 December 2026, based on [Step 4](https://github.com/holive/cue/commit/b0c8fbe1523b40bfe635a82e5e0b7fc612727957). Node 24.24.0, Codex CLI 0.180.0. The first record contains the digest of cases, protocol, prompts, schemas and tiers frozen before inference. The other records appear in execution order. `checks: false` is Step 4. The client verifies each requested model against the actual thread before inference. Only a final text snapshot goes into each new Session. One warm app-server serves both arms, with a new ephemeral thread for each call. The monitor can choose a different tier or capture different problem and objective fields. Compare the tier and writer input hash before attributing a difference to writing.

One AI reviewer outside the implementation task graded randomized left and right bodies before seeing the key, times or routes. It knew the task and targets. Phrasing could hint at a variant. A true key entry places decision checks on the left. Null means no visible body. Each bit in a rating records grounding, specificity, novelty with decision value and readability, in that order. Timing and words are scored separately. The same judgment cannot establish human benefit.

Time starts when the transcript arrives and ends at the Session advice event. It includes the default debounce, inference and validation. No browser paint, audio, Whisper, competing speech, cancellation pressure or expansion time is measured. Deadlines are synthetic. A late answer can win a content comparison while missing the opportunity. Words are whitespace-separated. Reported tokens are usage, with no estimate of billing or remaining quota. Isolated snapshots cannot establish meeting-hour interruption or meeting-minute resource rates.

## Results

| Per arm | Step 4 | Decision checks |
| --- | ---: | ---: |
| Timely hits / critical cases | 4/8 | 4/8 |
| Timely hits / published cards | 4/8 | 4/8 |
| Late cards / critical cards | 4/8 | 4/8 |
| Unwanted interruptions / quiet windows | 0/6 | 0/6 |
| Grounded, specific, new and readable before timing | 8/8 | 8/8 |
| Preferred on content / all pairs | 1/14 | 1/14 |
| First advice median / p95 (8, seconds) | 11.898 / 13.255 | 11.127 / 12.660 |
| Median words / within 8–25 | 22 / 8 of 8 | 22.5 / 5 of 8 |
| Monitor + writer calls | 14 + 8 | 14 + 8 |
| Reported tokens, active / quiet cases | 21,201 / 5,462 | 24,919 / 6,394 |
| Total reported tokens | 26,663 | 31,313 |

Setup took 417 ms once, outside the per-case timer. The trial used 17.4% more tokens. There were no failures, missing reports, retries, duplicates, rejected drafts, expansions or fallbacks. Both arms ran Luna High. Sol Low / Sol Medium / Astra Medium handled 1 / 5 / 2 baseline writers and 5 / 3 / 0 trial writers. No snapshot exercised concurrent review. Nearest-rank p95 is the maximum at this sample size.

| Critical case | Deadline (s) | Step 4 (s) | Trial (s) | Writer comparison |
| --- | ---: | ---: | ---: | --- |
| kiln | 12 | 12.742 | 12.520 | Sol Medium → Sol Low |
| licenca | 12 | 12.652 | 12.660 | Same input and Sol Low |
| log | 15 | 10.671 | 10.561 | Sol Medium, different monitor context |
| prazo | 9 | 13.255 | 11.487 | Sol Medium → Sol Low |
| estoque | 14 | 11.112 | 11.885 | Astra Medium → Sol Medium |
| poll | 12 | 12.571 | 10.147 | Same input and Sol Medium |
| archive | 10 | 9.802 | 10.303 | Astra Medium → Sol Low |
| equipe | 12 | 11.224 | 10.766 | Sol Medium → Sol Low |

Only two pairs matched both input and tier. Both tied on content. Their first-display changes were +8 ms and −2,424 ms (median −1,208 ms). Across all eight, the median paired change was −166 ms. Differences in actual routing, model variability and a single pass make a general speed or quality claim unwarranted.

- **Trial win, too late.** Both kiln answers found the 108 versus 100 shortfall. The trial showed the mechanism directly with “90 first firings and 18 second firings.” Both missed the 12 s deadline. The license answers also matched independent arithmetic. Six months at R$ 600 costs R$ 1,800 less than prepaying R$ 5,400. Nine months ties and ten favors annual. Both arrived late.
- **Baseline win.** On shared inventory, Step 4 showed how a reservation after the nightly sync could leave the same unit available online. The trial proposed a useful last-unit test but took 29 words and left the timing less explicit. Both were timely. With atomic shared reservation already tested, both stayed quiet.
- **Ties and misses.** Both writers distinguished shipping from arrival in Portuguese too late to meet the 9 s promise window. The trial caught the exit-poll selection issue in time but lost the pre-deletion archive check by 303 ms. Both caught stale price updates despite unique IDs and respected silence after revision checks. No unwanted card appeared, including while someone was already verifying shift coverage.
- **Next evidence.** Compare on fresh multilingual cases with independent human decisions and repeated moving speech. Distinguish routing from writing with more identical snapshots and tiers. Keep the Step 2 reserve separate. Do not infer better real meetings from a reviewer reading synthetic bodies.

### Historical diagnostics outside scoring

[Six separate monitor calls](monitor.jsonl) revisited the three [older writer examples](../first-view/samples.json), using 5,865 reported tokens. Both prompts invited Sol Low on the delivery estimate and Portuguese deposit question. This leaves the earlier sequencing assumption and missing approval trigger open for writer testing. On the covered handoff Step 4 invited Sol Medium while the trial waited. This is one avoided invitation. The baseline writer could still have declined to publish. No writer or actual interruption was measured in these diagnostics. The two runs together used 50 calls and 63,841 reported tokens.

## Reproduce

From the repository root with Node 20+ and `npm ci`, rescore the archived results without a model. Keep the default model configuration for the frozen digest.

```sh
npm test
d=evals/reasoning
node "$d/probe.mjs"
node "$d/score.mjs" "$d/run.jsonl" "$d/key.json" "$d/ratings.json"
```

For a fresh run, [set up Codex](../../docs/guide.md#codex-setup). Only the two commands marked `--live` use the subscription. The paired probe stops starting requests at 60 attempts or 95,000 reported tokens. The separate historical monitor probe has six calls at most. Protect the key and raw results until grading ends.

```sh
d=evals/reasoning
out=$(mktemp -d)
node "$d/probe.mjs" --live > "$out/run.jsonl"
node "$d/mask.mjs" "$out/run.jsonl" "$out/key.json" > "$out/packet.json"
# Give only the packet and protocol to the reviewer.
# Save their ratings as $out/ratings.json before revealing the key.
node "$d/score.mjs" "$out/run.jsonl" "$out/key.json" "$out/ratings.json"
node "$d/monitor.mjs" --live > "$out/monitor.jsonl"
```

Ratings are a JSON array with one object per case. Include `id`, `left` and `right` (four bits as a string, or null), `prefer` (left, right or tie) and a short `reason`. The masking tool refuses a changed digest or incomplete sample. Re-running can produce different advice. Retire these cases from unseen evaluation after this pass.
