# Automatic Conversation details

**Choose on demand.** The user can read a grounded insight without opening a dialog. The first expansion takes several seconds. Background generation would improve that wait but spend a second call on every displayed automatic reply. We do not know how often people expand. Reconsider if people routinely open details or need them immediately.

## What ships

1. Sol Low monitors, picks the writer tier and checks changed speech as before. The first writer returns validated facts and open questions plus either silence or a title for history, the complete body, an exact recent quote and a reference index. The 520-character body allowance preserves qualifications. Only validated, current or reviewed cards pass the existing display and duplicate gates.
2. The server puts an opaque ID on each published automatic reply. It keeps up to 32 such entries for this session and source. Each snapshot contains the original recent speech and insight with the exact quote and cited note text. No current note lookup, new speech, prior memory or instructions from the browser enter an expansion.
3. The first Why? or Alternatives request uses the original writer tier with normal capability fallback in an isolated thread. The optional response can only populate rationale, suggested wording and two alternatives. Both dialogs share a single in-flight request and cache the validated result. The original quote and note remain available without a successful call.
4. Closing the dialog lets a pending call finish for that card. Pause and changed controls cancel pending calls. Source changes and End retire the snapshots. Already loaded explanations remain part of local history until End. Failures have fixed messages and no automatic retry. Expansion has separate timing, usage and concurrency accounting. The shared Codex process and provider can still experience contention or outages.
5. The browser keeps the original bookmark and log entry. Only the matching open dialog can change. Conversation expansions leave facts, prior titles and last reply unchanged. Manual Reply now still gets a full answer. Historical Step 2 replays use their own engine adapter.

[Solo](../../docs/guide.md#solo) now uses the same on-demand path in live sessions and scripted replays. It omits suggested wording from the optional call and keeps explicit requests in the first answer. Only the latest undismissed reply can gain follow-up context from an expansion. The measurements below cover Conversation only.

## Signed-in writer probes

[Recorded synthetic outputs and usage](samples.json), 25 December 2026. Codex CLI 0.180.0, Node 24.24.0. The six [first-view inputs](../first-view/samples.json) plus clearance and door from the [Conversation cases](../conversation/cases.mjs). Same tier within each pair, alternating full-first and split-first order. One direct call per condition, then one expansion for each successful primary. The timer covers writer dispatch through local validation, excluding connection setup, speech, Luna, scheduling, transport and rendering. Nearest-rank p95 is the maximum here.

| Seven valid pairs | Calls | Reported tokens | Median | p95 |
| --- | ---: | ---: | ---: | ---: |
| Full Step 3 writer | 7 | 13,631 | 6.339 s | 8.011 s |
| First response | 7 | 11,747 | 3.965 s | 5.554 s |
| Optional expansion | 7 | 4,217 | 4.527 s | 4.988 s |

The median within-pair gain was 2.263 s. With no expansions, reported writer tokens fell 13.8%. Opening every reply took 14 calls and 15,964 tokens, up 17.1%. Background generation after display would spend those same 14 calls even with no openings. At uniform random expansion rates the estimated token break-even point was about 45%. This excludes monitors, retries and unknown cancellation costs. These are isolated writer probes, so no meeting-minute rate or real expansion rate can be inferred.

**All attempts.** The initial eight full writers used 15,516 tokens and passed 8/8. Eight primary writers used 13,406 tokens and passed 7/8. All seven attempted expansions passed. The Portuguese note case failed before publication. The original probe retained only a failure flag. Two separate repeats gave one exact speech quote rejection and one success. The primary prompt now explicitly separates speech evidence from excerpt citations when notes are present. Two subsequent note probes each cited the approval trigger and quoted speech correctly. All three follow-up expansions passed. These retries are separate diagnostics, excluded from the matched comparisons. Total across all runs was 30 calls and 41,604 reported tokens.

**Content matters.** The handoff insight distinguishes independent work from a faster start. Rollback asks whether orders remain readable. The door explanation leaves measurement with Joana. The delivery case still assumes sequential work. Without a note the deposit question contrasts payment and confirmation of receipt, missing approval as another possible trigger. Both writers offered additional metrics on an already-covered handoff when invoked directly. This bypasses Luna and does not test production precision, silence or timeliness. No human scoring or microphone run.

## Offline display replay

Four matched inputs in Chromium 141.0.7390.0 over the actual loopback WebSocket, one synthetic segment per input. We replayed the measured durations above with the normal 1.8 s debounce, instantaneous fixture monitor and no intervening speech. First display runs from transcript insertion to the insight appearing in the DOM. Expansion runs from clicking Why? two seconds later to the suggested line appearing in the dialog. Idealized background generation starts when the writer finishes, with no queueing, interference or cancellation. Only the on-demand strategy ships.

| Strategy, four each | First display median / p95 | Expansion median / p95 | Errors |
| --- | ---: | ---: | ---: |
| Full | 8.138 / 8.677 s | 0.006 / 0.009 s | 0 |
| On demand | 6.387 / 7.374 s | 4.602 / 4.761 s | 0 |
| Modeled background | 6.387 / 7.370 s | 2.588 / 2.744 s | 0 |

| Case | Full, ms | On demand, ms | Background, ms |
| --- | ---: | ---: | ---: |
| Delivery | 7475 / 4 | 5775 / 4212 | 5775 / 2205 |
| Deposit | 7993 / 6 | 5722 / 4705 | 5727 / 2691 |
| Rollback | 8677 / 9 | 6998 / 4499 | 6998 / 2484 |
| Handoff | 8282 / 5 | 7374 / 4761 | 7370 / 2744 |

Each pair is first display / expansion. All three strategies missed a 4 s illustrative target in 4/4 cases. There was no real decision deadline. No acoustic capture, transcription or live browser inference was measured.

## Reproduce

Run from the repository root. The browser checks use optional Playwright 1.62.1 as in [first-view setup](../first-view/README.md). Set CHROMIUM for an existing executable. No microphone, account or model is needed for these checks.

```sh
npm test
node --test test/details.test.mjs
node evals/first-view/browser.mjs
node evals/details/browser.mjs
node evals/details/timing.mjs
```

The [session tests](../../test/details.test.mjs) leave expansion pending indefinitely, introduce new risks, resolve two requests in reverse order and test cancellations, expiry, silence, duplicates, retries, bad evidence and citations. The [browser checks](browser.mjs) exercise the actual app and server at 320 px, including keyboard focus, bookmarks, escaped text, changing sources, pause and End.

The following optional commands consume subscription usage. They print synthetic results only. The note-only option uses the current corrected prompt.

```sh
node evals/details/probe.mjs
node evals/details/probe.mjs --note
```
