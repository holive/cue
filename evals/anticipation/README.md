# Anticipation across finalized segments

**Keep ordinary Conversation (A) as the default.** To try the two opt-in paths see the [guide](../../docs/guide.md#conversation). This pilot concerns a narrow case, a developing quantitative decision. It does not change partial speech recognition, Solo, Reply now, retrieval, details or the independent invitation policy.

## Where the time goes

The [Step 2 traces](../conversation/pilot/results.jsonl) have four moving A trials. Seven completed monitors took a median 5.09 s. Three completed full writers took 6.36 s. One late review took 2.31 s. Another five calls were canceled. The shared CLI and short thread setup were already in place. The two displayed replies each arrived about 12 s after the key line, including about 1.8 s in the queue. Capture and transcription times are unknown because the clock starts at transcript arrival. These historical stages can overlap. Step 4 subsequently shortened the automatic writer, so current A is measured afresh.

## What ran

One previously unrun set of [six synthetic meetings](cases.json), one rotation, 18 trials, Node 24.24.0, Codex CLI 0.180.0. The [protocol](protocol.md) fixes the rules before live inference. A uses Step 6 (`3cd11a78fabe61a5a2dacc64215cf55ab233c4ca`) with Step 5 disabled. S prepares an ordinary automatic primary reply on Sol Medium independently of Luna. X changes that early writer to Astra Medium. Both share the same separate Luna High check. The original monitor sees no speculative output. A same-revision invitation, current matching excerpts, validated opening evidence, a fresh decision quote, sufficient writer tier, distinct title and an unexpired review must coincide. Otherwise the invitation goes straight to the normal writer. Silence never becomes an invitation. A reused draft contributes only the displayed card to history. Neither speculative facts nor speculative questions become memory.

A connected, idle session can start once per 30 seconds when a finalized line has at least eight space-separated words and two distinct numeric strings. Dates and identifiers can trigger this heuristic and spoken numbers can evade it. A third segment, change of steering or source, pause, end, direct request or 15-second expiry discards the work. The TTL limits resource use. It cannot predict a human decision deadline. Models see no evaluation labels or clocks. Changes of meaning depend on semantic judgment, which can fail.

The archived run used General and synthetic speech only. The sole post-freeze change to the tested logic stripped local filename, line and search metadata from a cited note before private review. Without notes the serialized input is identical. The [probe](probe.mjs) verifies the preregistered digest and the release digest when rescoring the archive. A new run always uses the fixed code. No real notes were read, and no Step 2 validation cases were used.

## Reproduce

Run from the repository root with dependencies installed. These commands are offline.

```sh
npm test
node evals/anticipation/probe.mjs
node evals/anticipation/score.mjs --score evals/anticipation
# Optional, with Playwright and Chromium available as in ../details
node evals/anticipation/browser.mjs
node evals/details/browser.mjs
node evals/first-view/browser.mjs
```

The next replay uses the signed-in subscription and takes just over six minutes. Stop starting work at 90 calls or 130,000 reported tokens. Outstanding calls can exceed the token limit. Preserve the whole new directory for review.

```sh
dir=$(mktemp -d)
node evals/anticipation/probe.mjs --live > "$dir/run.jsonl"
node evals/anticipation/score.mjs --mask "$dir"
```

Give a separate reviewer only `packet.json` and the [instructions](protocol.md). Return one JSON array in `ratings.json` with each token exactly once. Each row needs `token`, `marks` as four characters such as `"1111"`, booleans `stale` and `duplicate`, and a brief `reason`. Then run `node evals/anticipation/score.mjs --score "$dir"`. The [traces](run.jsonl), [mapping](key.json) and [ratings](ratings.json) are sufficient for offline rescoring. No private draft content or CLI transport payloads are logged.

## Results · 25 December 2026

A separate AI reviewer saw first bodies in random order, speech through display and the rubric. Wording, such as leading with a direct answer, could give clues. All nine bodies passed the four checks. The numerical checks in [the tests](../../test/anticipation.test.mjs) independently verify the 200 MB deficit, one excess box and two remaining votes after losing the largest zone. These are proxy judgments. No human decision, audio, transcription or browser paint was measured.

| Seconds from decision question to useful display | A | S | X |
| --- | ---: | ---: | ---: |
| Recorder spool | 10.036 | 6.661 | 7.079 |
| Entrega das caixas | 10.314 | 11.254 | 5.550 |
| Write quorum | 9.616 | 5.790 | 6.766 |
| Median / p95, n = 3 per variant | 10.036 / 10.314 | 6.661 / 11.254 | 6.766 / 7.079 |
| Paired median gain over A | — | 3.375 | 2.957 |

Each variant covered all three decisions on time with three cards. Each kept all three quiet meetings silent, zero unwanted cards per quiet hour over just 57 seconds per variant. No premature, stale, late or duplicate displays. First bodies ranged from 16 to 24 words. X's last monologue check was canceled at the end. Silence there establishes only what was displayed during the replay.

Both early variants reused drafts for the recorder and quorum. The recorder warning quantified the missing space. The two quorum drafts also suggested distributing the voters 2–2–1. On boxes both reviews lost the race and the normal Sol Low writer ran. S made the deadline by only 146 ms. X's initial monitor finished before replacement and its writer used the updated context. Its fast box answer cannot be credited to an Astra draft. Across all three pairs X was 418 ms slower than S by median paired difference.

| Resource use | A | S | X |
| --- | ---: | ---: | ---: |
| Attempts / canceled without usage | 22 / 6 | 29 / 9 | 28 / 9 |
| Reported tokens / difference from A | 16,434 | 22,611 / +6,177 | 21,265 / +4,831 |
| Private attempts / wasted | 0 / 0 | 9 / 5 | 9 / 5 |
| Wasted calls, reported tokens / missing reports | 0 / 0 | 3,332 / 3 | 3,233 / 3 |
| Active calls / reported tokens per minute | 10.74 / 9,551 | 14.33 / 12,108 | 13.43 / 11,932 |
| Quiet calls / reported tokens per minute | 10.58 / 6,101 | 13.76 / 9,616 | 13.76 / 8,400 |

The rapid correction canceled a draft. The abandoned conveyor report and the box decision each consumed a private draft and a canceled review. These five calls occupied a summed 19.48 s in S and 15.48 s in X, overlapping foreground work. The nonnumeric monologue started no private work. All 24 canceled attempts lacked usage reports, so the 60,310 reported tokens cannot establish the total or a reliable cost ratio. No retries, failures, tier fallbacks or detail calls occurred. CLI startup took 1.07 s before the timed meetings.

Completed monitors in active meetings started about 1.80 s after their latest input in every variant. The three invitation checks per variant took a median 4.01 s in A, 4.11 s in S and 4.95 s in X. All six S/X invitations overlapped private work. There was no scheduler wait for the review. The shared model service may still contend for capacity. Different monitor replacements and a single rotation prevent attributing the duration changes to contention.

**Decision.** Retain A. Both experiments exceeded the 10% extra call allowance in active and quiet meetings. X showed no additional useful coverage or paired speed gain over S. Revisit a more selective trigger on fresh quantitative and nonnumeric decisions, with human review and complete usage, before considering adoption. Restart without `CUE_ANTICIPATE` to turn the experiment off.
