# Does switching monitors improve Cue's memory?

December 24, 2026 · Conversation mode · Phase 2.1, commit `b3d19b2`

**Keep Luna High as the default for now.** Sol Medium tied it on memory. Sol Medium did invite a reply when the speakers defined success, which merits a repeated test. Sol Low made the same kind of memory error that prompted the experiment.

## Blind pilot

Three model agents received Cue's monitor instructions, output schema and the same English and Brazilian Portuguese inputs. They did not see the grading criteria or one another's answers. The first case ran alone. Each agent then handled six groups of six inputs in its own conversation. This produced 111 decisions across 37 checkpoints. Within a group, the agent could see other examples. Earlier groups also remained in context. The separate Codex run below isolates each turn.

| Monitor | Both memory fields correct | Missed invitations | Unnecessary invitations | Total invitations |
|---|---:|---:|---:|---:|
| Luna High | 32/32 | 1/8 | 0/7 | 28/37 |
| Sol Low | 31/32 | 0/8 | 0/7 | 24/37 |
| Sol Medium | 32/32 | 0/8 | 0/7 | 27/37 |

The first 25 cases included 20 memory checks, eight occasions to contribute and seven occasions to wait. We left ten timing decisions ungraded because reasonable colleagues could disagree. The 12 follow-up checks tested memory only. For each of six obstacles, we changed the preceding sentence to distinguish a dependency in the current project from a genuine topic switch. All three agents handled all 12 correctly.

### Two decisions worth inspecting

1. **Approval at segment 9.** The starting problem was time lost between teams. With the last two segments marked fresh, Sol Low replaced that problem with the sign-off requirement. Luna High and Sol Medium retained it. With only the last segment fresh, all three retained it. The earlier live Luna replay had stored segment 9, so the failure did not reproduce consistently. The replay supplied segment numbers and titles. The exact original model inputs were unavailable.
2. **Success at segment 14.** All three received the original delay problem and the desired outcome. When the speakers proposed measuring whether they could finish without help, Luna waited. Both Sol agents invited a reply. Our rubric favors pointing out that independence alone cannot show whether waiting time fell. An invitation alone cannot establish what the reply writer would have said.

This pilot evaluates the monitor alone. Reply generation and relevance review were held out to keep downstream responses from changing subsequent inputs. No models or defaults in the app were switched. The pilot does not establish live latency, billed usage, end-to-end quality or a statistically reliable winner.

## Reproduce or extend

From the repo root, after `npm ci`, choose one command.

| Command | What runs | Model calls |
|---|---|---:|
| `node scripts/benchmark-monitors.mjs` | Rescore the saved pilot offline | 0 |
| `node scripts/benchmark-monitors.mjs --live --focus` | Two versions of the approval checkpoint and the success measure | 9 |
| `node scripts/benchmark-monitors.mjs --live --focus --rounds=3` | Repeat those three decisions with rotating model order | 27 |
| `node scripts/benchmark-monitors.mjs --live` | All 37 checkpoints, one round | 111 |

Live runs use the signed-in Codex CLI and consume subscription usage. No microphone, client transcripts or local knowledge files are needed. The benchmark reuses Cue's monitor prompt, structured output, validation and ephemeral thread transport. It sends the same starting context to each model. It rotates the order of the three routes across cases and rounds. A missing tier stops the run. An interrupted comparison reports only complete triples, although an unfinished triple can still consume usage.

Add `--json` for each decision, the failing checks and, on live runs, raw usage and elapsed milliseconds. Progress goes to standard error. This example saves a focused run locally.

```sh
mkdir -p .local
node scripts/benchmark-monitors.mjs --live --focus --rounds=3 --json > .local/monitor-run.json
```

**Scoring.** Each memory case passes only if both fields match after Cue's normal fresh-quote validation. The rubric checks unchanged values, explicit clearing or a required verbatim fragment for a new value. Invalid quotes are flagged separately even if Cue preserved the right state. The decision grade compares invite versus wait. Suggested reply tiers are recorded without imposing one correct choice.

**Timing and cost.** Live p50 and p90 use nearest-rank times from the start of each isolated monitor request to its result, including thread setup. Initial connection, scheduling, generating replies and reviewing drafts are excluded. Usage totals require complete reports. The illustrative uncached USD calculation uses rates consistent with the supplied replay estimates, per million input and output tokens respectively. Luna uses $0.10 and $0.50. Sol uses $2 and $10. Cached inputs are counted at full price for this comparison. Reasoning tokens are already included in output. These figures do not measure ChatGPT charges or remaining quota.

The signed-in Codex app server stopped during startup on a read-only filesystem in the pilot environment. The recorded data contains agent decisions only. The live runner was tested separately with a simulated server, whose timings and usage are excluded.

See the [inputs and grading criteria](../scripts/monitor-cases.mjs), [recorded answers](monitor-agent-run.json) and [scoring code](../scripts/monitor-comparison.mjs).
