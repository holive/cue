# Conversation replay

**Keep A in production.** This is a benchmark for automatic Conversation only. The browser cannot enable the experimental services. Solo, manual replies, display, retrieval and production routing stay as they were. Nothing in the replay reads a microphone or selects a real project folder.

**Step 3 compatibility.** The production app keeps A’s routing and now shows the body first. This controlled replay retains the Step 2 writer instructions for A, F and H, derives B and C from those same instructions, and still grades the title first. Use the [separate first-view check](../first-view/README.md) for the current prompt and browser presentation.

## First run

Use Node 20+ from the repository root after `npm ci`. The following are offline.

```sh
npm test
node --test test/conversation-eval.test.mjs
npm run eval:conversation -- --dry-run
npm run eval:conversation -- --split validation --repeat 3 --dry-run
```

The [fixtures](cases.mjs) cover 60 synthetic scenarios, five English and five Brazilian Portuguese in each of six categories. One of each language per category is held back from development. No live model saw the 12 validation cases in the pilot. The offline suite exercises both replay modes across all 60 with simulated engines. Never use those scores to choose a model.

The next commands need a supported Codex CLI (0.179.0 or 0.180.0) signed in with ChatGPT. Preflight starts Cue's normal app-server without inference. Only `--live` sends synthetic speech and context to the subscription. The first live command runs one frozen triple. The second reproduces the pilot design and takes several minutes.

```sh
npm run eval:conversation -- --preflight
npm run eval:conversation -- --live --case delivery --mode frozen
npm run eval:conversation -- --live --case delivery,deposit,covered-order,rollback-partial
```

Each run has a 75-attempt ceiling and stops starting calls after 120,000 reported tokens by default. `--max-calls` and `--max-tokens` adjust those limits. In-flight work can cross the token threshold and canceled requests may report nothing. These are safeguards, not a quota estimate. The default full development plan exceeds this allowance. Inspect a dry run first. Use `--case` subsets or deliberately change the budgets. Keep matched triples together. Incomplete runs cannot establish a winner.

## What is compared

| Variant | Relevance and writing | Output |
| --- | --- | --- |
| A | Sol Low and the normal difficulty router | Full |
| B | Sol Low followed by Sol Medium if invited | Compact |
| C | Sol Medium checks relevance, captures memory and writes in one request | Compact |
| F | Sol Low followed by Sol Medium if invited | Full |
| H | Original pre-scheduler Session in a separate checkout | Full |

Use `--variants ABCF` to isolate shortening with B versus F. Use C versus B for combining calls at the same writer tier. A versus B changes both routing and length. A fallback remains visible in the selected tier, route and actual thread model. Exclude unmatched routes from causal claims. The benchmark uses a single app-server, a fresh ephemeral thread per inference, and Cue's normal authentication, retries and review. A compact card has title, body, exact evidence and reference. Both compact variants use identical limits, local evidence checks and no optional detail. C adds quoted problem and objective updates. Only a current snapshot may update facts and open questions. New speech triggers the same bounded relevance review before display. Changing source, steering, pause or end invalidates pending work.

Frozen trials feed the identical transcript prefix through the scheduled Session up to each opportunity's evidence. A silence trial gets the entire transcript. Only content is scored. Moving trials inject each final segment at its own absolute offset, including while models work. The scheduler keeps its 1.8 s debounce, burst bound and overlap rules. Variants rotate across scenarios and repetitions. The declared end cancels outstanding calls. Display means the Session advice event, a proxy for the first visible line. Browser paint, transcription, expansion, live audio and actual decision changes are unmeasured.

To isolate scheduling, create a clean historical worktree and run the first two commands offline. The last command is an optional subscription-backed comparison. Use identical case and mode selections separately for H and A. H uses the old Session with the same instrumented transport. H has no separate validation timer.

```sh
git worktree add --detach ../cue-before bf0604925022f07351c5bef0c0ea044cb87af535
CUE_HISTORICAL=../cue-before node --test --test-name-pattern='pinned historical' test/conversation-eval.test.mjs
npm run eval:conversation -- --live --case delivery --mode moving --variants H --historical ../cue-before
```

With instantaneous wait-only engines over all 60 moving cases, H started 169 checks versus 180 after Step 1. One minute of continuous filler produced 5 versus 9. In the three-risk burst H checked at 1.8 and 13.8 s. A checked at 1.8, 4.1, 7.8 and 13.8 s. This measures the cost in starts. No subscription inference entered these counts.

## Independent scoring

The harness prints the local output directory. Keep `plan.json`, `key.json`, `results.jsonl` and `usage.json` private from reviewers. Send only the shuffled `blind.json` to an independent human reviewer. Length and wording may still suggest the variant. Save the completed copy as `ratings.json`. Do not change packet IDs, evidence, order within a card, or labels.

* Read only the first `heard` transcript lines when judging each display. Use the supplied reference calculation if present. Judge `useful`, `readable` and `depth` on `first` alone. Can the user act at a glance? Does it identify a mechanism or consequential distinction?
* Use the full card for `novel`, `grounded`, `ownership` (true means preserved), `misleading`, `stale` and `duplicate`. Evaluate both the quote and the inference. All ratings are booleans. Set `match` to one policy index, including for a late answer, or -1 if unrelated. Add a short `reason`.
* Judge the final memory independently with `memoryCorrect` and flag evidence of obsolete or cross-session writes with `staleUpdate`. Record ambiguity in `comment`. An accurate final snapshot cannot prove that every intermediate write was safe. Inspect the trace and lifecycle tests separately.
* Run `npm run eval:conversation -- --score DIR`. The scorer checks the packet against the original display, rejects missing grades and writes `report.json`. Use a fresh copy of the run for another reviewer. Files are created exclusively.

Each useful, novel, grounded, readable, ownership-safe intervention gets at most one opportunity in the interval from actual evidence arrival to, but excluding, closure. Stale, misleading, early, late and duplicate displays cannot earn credit. The first qualifying display consumes the opportunity. Later matches are duplicates. All displayed cards remain in the precision denominator. All labeled opportunities remain in recall, even with no draft. Late rate uses displayed cards. Silence windows include post-decision tails and entire deliberately quiet scenarios. Failures cannot earn justified silence. Resource rates separate whole active meetings from wholly quiet meetings and include canceled starts. Missing token reports yield a null rate, with partial observations listed separately.

Raw calls include requested routing, observed model and sent effort. Login, thread creation and turn acknowledgment are separate RPC durations. First output (when a delta is observable) and completion are offsets from inference start. Validation and display use the meeting clock. Process startup through readiness includes initial login and discovery. Nulls indicate unavailable measurements. Overlapping phases must not be added. Neither thread creation nor the first delta establishes model loading time.

## Pilot and decision · 25 December 2026

[Preregistered gates and inputs](pilot/plan.json) · [Measured traces](pilot/results.jsonl) · [Masked AI review](pilot/ratings.json) · [Mapping](pilot/key.json)

The archived pilot used Luna High for the separate monitor and reviews. New runs use Sol Low. The pilot used CLI 0.180.0 and Node 24.24.0 on the Step 1 working tree with benchmark instrumentation. Four development cases, one rotation, two languages and two modes gave 24 trials. The reviewer was a separate AI session acting as orchestrator, masked to the mapping. This supplies provisional diagnostics only. No blind human ratings or held-out subscription measurements were collected.

| Moving | Critical on time | Valuable / shown | Silent windows undisturbed | Useful latency median / p95 (n) | Calls | Known tokens | Missing usage |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | 1/3 | 1/2 | 4/4 | 12.03 / 12.03 s (1) | 16 | 12,572 | 5 |
| B | 1/3 | 1/3 | 3/4 | 10.85 / 10.85 s (1) | 14 | 11,205 | 4 |
| C | 2/3 | 2/4 | 3/4 | 7.66 / 9.24 s (2) | 13 | 14,154 | 4 |

Frozen content coverage was 3/3, 2/3 and 2/3 respectively. Frozen calls used 9,138, 8,025 and 6,982 tokens. Across both modes there were 61 calls and 62,076 reported tokens, with 13 canceled calls missing usage. A separate monitor probe used 803 tokens. No fallback or retry occurred. All rates over these very short samples are unstable.

* Delivery was the only shared timely hit. C took 6.07 s versus 10.85 s for B and 12.03 s for A. All three deferred release dependencies to the body.
* For the partial migration test, A lost the draft in review, B displayed 4.03 s after closure and C displayed before closure. The concrete old-version read test still required the body.
* All three moving deposit headlines omitted the concrete trigger. On the labeled quiet invoice case, C identified a plausible crash between charging and recording. That failure is distinct from simultaneous retries. Retain the original silence label for this trial and refine the next dataset before rerunning.

To reproduce the pilot report offline, copy the archived data to a fresh directory. To obtain an ungraded packet for a human instead, copy only the plan and results and use `--packet DIR`.

```sh
dir=$(mktemp -d)
cp evals/conversation/pilot/* "$dir/"
npm run eval:conversation -- --score "$dir"
```

Keep A. C has one matched latency win, incomplete usage and a silence regression under the original labels. B missed the rollback window. No architecture clears the [decision gates](replay.mjs). The report compares matched rounds, resampling whole scenarios 1,000 times for paired 95% intervals. Null intervals mean insufficient defined samples. Require three rotations on all 12 reserved cases in both modes with independent human ratings, complete usage and matched routes. Require a 1.5 s median paired improvement or 10 percentage points more timely critical recall against both comparators. Allow at most 5 points loss in each quality and silence measure, zero stale or cross-session writes, and at most 1.25 times tokens and 1.10 times calls per minute in quiet and active meetings. Require intervals to clear the relevant bounds. Prefer B on a tie only if it independently clears A. F and H still need matched subscription runs. Rollback is simply to stop the experiment and use the unchanged default, or revert this benchmark commit to Step 1.
