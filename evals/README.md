# Cue evaluation history

Run the [timed Conversation benchmark](conversation/README.md) for synthetic, continuous English and Portuguese replays. It defaults to planning only.

Run the [isolated Solo monitor comparison](monitor.md) with `npm run eval:monitor` to test when the Sol Low monitor starts an answer.

**Can Cue notice that a team is about to measure the wrong thing?** In the [16-line handoff replay](https://github.com/holive/cue/blob/cd17998a89259c8f35cbedd4d8013707b0c246c7/public/data.js#L35-L52), the speakers start with a delay between teams. Later they agree to check whether people can finish without help. Both things matter. One can improve while the other stays the same.

| Moment | What happened |
| --- | --- |
| Segment 1 | “We keep losing time between teams.” |
| Segment 3 | “Everyone would know what to do next without asking around.” |
| Segment 9 | A sign-off requirement enters the discussion. Does Cue still remember the delay? |
| Segment 14 | “If they can finish without asking for help. I can collect that feedback.” |

One useful intervention came from **Sol at 03:19 in Phase 2.2**.

> The team can finish without help and still lose time between teams. Record the time from transfer to the next action. Compare it with a similar transfer under the current process. If no comparison is available, report the wait without claiming it decreased.

The reply names the missing comparison and explains what the team can conclude without a baseline. Timing matters too. It appeared seven seconds after the last transcript line.

## Replay results

These are individual observations from the original **Replay demo lines** in Conversation mode. Choose **Replay team handoff** to reproduce them. The new [Solo coding replays](solo.md) have separate checks. The six runs with diagnostics used General and processed all 16 segments. The earlier baseline has only the five cards copied from the screen. The [replay archive](handoff-replays.json) preserves all 37 supplied cards and selected diagnostics, including the last Phase 2.2 card captured separately in **Why?**.

| Phase | Cards | Words | Words/card | Avg time | Calls | Tokens | Est. USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 5 | 386 | 77.2 | — | — | — | — |
| 1 | 2 | 135 | 67.5 | 20.0 s | 21 | 18,907 | 0.0874 |
| 1.5 | 7 | 490 | 70.0 | 16.2 s | 21 | 23,165 | 0.0428 |
| 2 | 7 | 472 | 67.4 | 15.9 s | 19 | 22,902 | 0.0444 |
| 2.1 | 5 | 401 | 80.2 | 17.4 s | 20 | 22,141 | 0.0325 |
| 2.2 | 6 | 452 | 75.3 | 14.5 s | 18 | 21,828 | 0.0391 |
| 2.3 | 5 | 330 | 66.0 | 18.8 s | 22 | 26,564 | 0.0467 |

- **Words** count whitespace-separated words in the title, explanation and suggested line. Expanded details, timestamps and interface labels are excluded.
- **Avg time** covers the first model call through display for shown replies. Capture, transcription and scheduling wait are excluded. The replay supplies text directly, so it cannot evaluate microphone or transcription quality.
- **Calls** sum monitoring checks, reply attempts and relevance reviews. All six diagnostic snapshots had usage reports for every call. USD estimates come from Cue's displayed rates. Actual subscription usage and charges are unknown.
- **Phase** follows the order in which the replays were reported. Each `referenceCommit` points to the associated implementation. The local builds did not report a commit ID. Dashes and nulls indicate missing data.

## What changed

| Run | Observation |
| --- | --- |
| Baseline | Cue suggested Monday at 10. The speakers gave a day but no hour. |
| 1 | Four of six drafts were superseded. The first visible reply arrived at 02:02, after the last transcript line. |
| 1.5 | All seven attempts reached the screen. Several returned to Friday, and one proposed the end of next week without a clear basis. |
| 2 | Four replies carried timestamps between 00:48 and 00:51. Treat timing cautiously. The session clock changed in Phase 2.1. |
| 2.1 | The desired outcome stayed at segment 3, but the problem moved to segment 9. Approval took the place of the original delay. |
| 2.2 | The final reply received problem 1 and outcome 3 and suggested comparing waits. Two Friday replies overlapped. At 01:28 the suggested line took over the other speaker’s calendar check. |
| 2.3 | The final reply again received 1 and 3. At 01:34 Cue distinguished calendar availability from a decision without promising to check the calendar. At 01:58 the body compared waits, although the headline still called independence a pass. |

### Reading the latest comparison

Phase 2.3 displayed **27% fewer words** than 2.2. One fewer card accounted for part of that. The average card was **12% shorter**. The suggested lines alone shrank from 27.2 to 25.4 words on average.

The tradeoff in these runs was time and usage. Average reply time rose from 14.5 to 18.8 seconds. Calls rose from 18 to 22. Luna ran one fewer check, the writer made one more attempt and reviews rose from three to seven. Two drafts were dropped in 2.3, one for a topic change and one as potentially misleading. The discarded text is unavailable, so the reasons alone cannot tell us whether those decisions were correct.

The last transcript arrived at 03:12 in 2.2 and 02:00 in 2.3. Pacing affects which lines arrive while a draft is being written. With one run per phase, we cannot separate prompt effects from timing and model variation.

## Separate monitor experiment

The [blind monitor comparison](https://github.com/holive/cue/blob/c371a4c204e77bd1b1de9fd85210ed8797795d87/experiments/monitor-comparison.md) used 37 matched checkpoints per model, for 111 decisions. Luna High and Sol Medium each got both memory fields right on 32 of 32 graded cases. Sol Low got 31. Luna missed one of eight opportunities to invite a reply. Both Sol variants caught all eight.

That pilot retained Luna High. Cue now uses Sol Low for monitoring and relevance checks. This was a grouped agent pilot with shared context within each model's run. It tested the decision to invite a reply. It did not measure the quality of the resulting advice, live latency or cost.

## Add another observation

1. Use **Replay team handoff** with **Conversation** and **General**. Wait for the last pending decision before copying the cards and diagnostics. Check that the card count matches **Replies shown**.
2. Append a run to [handoff-replays.json](handoff-replays.json). Record the actual commit when known, pacing and any manual interventions. Keep the original timestamps. Use synthetic inputs only.
3. Run `node evals/summarize.mjs` from the repository root. It checks totals and prints the Markdown table offline. Update the table above and add a brief observation with a timestamp.
4. Before drawing conclusions, repeat at comparable pacing and try a different scenario. Check whether advice arrived in time, changed the next decision, respected who volunteered and stayed silent when the issue was settled.

For a different scenario, [the focused quality check](../scripts/check-conversation.mjs) covers English and Portuguese commitments, a repeated constraint and a new risk during a database restore. Run `node scripts/check-conversation.mjs --quality` with Codex signed in. That command uses subscription requests.
