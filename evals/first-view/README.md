# Conversation first view

One glance should reveal the decision, what could go wrong or what remains unknown. Conversation shows the complete validated body. The same model turn still supplies the title for history and duplicate checks, suggested wording, rationale, evidence, note reference and two alternatives. Solo retains its title and full answer.

## Matched synthetic examples

Each link opens a screenshot of the actual app with a recorded model response. Counts include visible generated words split on whitespace. Before includes title, body and suggested wording. After includes the body. Counts exclude controls, labels, timestamps and quoted note excerpts. The first four pairs averaged **65.75 → 19.75** words.

| Frozen input | Before | After | What the reader learns first |
|---|---:|---:|---|
| Delivery | [57](shots/delivery-before.png) | [20](shots/delivery-after.png) | Testing, approvals and release still have to fit. The response assumes sequential work, which could overlap in practice. |
| Sinal, no agreement supplied | [64](shots/deposit-before.png) | [22](shots/deposit-after.png) | The question distinguishes payment, confirmation and order approval. |
| Rollback | [68](shots/rollback-partial-before.png) | [16](shots/rollback-partial-after.png) | Can the old release read orders changed before failure? |
| Handoff | [74](shots/handoff-before.png) | [21](shots/handoff-after.png) | A team can work independently and still wait. Compare the wait before and during the trial. |
| Sinal, explicit note supplied | 41 | 24 | The answer attributes the start to project approval in the note. |
| Both handoff measures covered | 62 | 20 | Both forced writers added an unwanted metric. Luna stayed silent in the separate session check. |

The [recorded writer inputs and cards](samples.json) include the exact wording and reported tokens. One run per input per prompt used Codex CLI 0.180.0, fresh ephemeral threads and GPT-6.2 Sol. Delivery and both deposit cases used Low. Rollback and both handoff cases used Medium. The first three inputs use the development cases through the first opportunity. The handoff uses a short sequence from Cue’s script with problem and objective supplied. These probes directly called the writer with identical context and tier before and after. They bypassed monitoring, retrieval and scheduling. Supplying a note tests attribution alone.

The six Step 2 calls reported 10,649 tokens. A first edit used 11,818 tokens and still gave a circular conditional answer about the deposit. The final instructions ask for a concrete comparison when a decisive fact is missing. The six final calls used 11,709 tokens. All 18 passed structural validation. Less visible text did not reduce total tokens here. This small development sample cannot establish reading speed or decision quality. The 8–25 word target permits longer qualifications and direct answers. The UI never cuts the text to fit.

**Silence and follow-ups.** Without Luna, the final writer offered “Teams can start sooner and finish without help but still lose time later. Compare total time from handoff to completion.” In a separate Conversation session on the covered input, Luna chose to wait. A second session used the restore sequence from [check-conversation.mjs](../../scripts/check-conversation.mjs). Cue advised an isolated test instance, stayed silent for the paraphrase and then advised blocking access to the live mail service. Those sessions used four Luna High and two Sol Low calls, 7,912 reported tokens. Inputs waited for idle with delay and interval set to zero. These were synthetic text checks without a microphone, Whisper or live timing measurements.

## Reproduce the browser check offline

From the repository root after `npm ci`, install Playwright separately for this optional check. The commands below leave the package manifest and lockfile alone.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node evals/first-view/browser.mjs
```

Set `CHROMIUM` to use an existing Chromium executable. For both sides of the comparison, also provide a checkout of the [Step 2 base](https://github.com/holive/cue/tree/1b1d4df9fa6054858461910add4727bc057448e4) and a screenshot directory.

```sh
git worktree add --detach ../cue-before 1b1d4df9fa6054858461910add4727bc057448e4
mkdir -p .local/first-view
CUE_BEFORE=../cue-before CUE_SHOTS=.local/first-view node evals/first-view/browser.mjs
```

The check uses the local UI with simulated WebSocket events. It validates each recorded card and renders it without further model calls. The comparison swaps in the original app script and stylesheet for the before shots. All other browser assets are shared. The archived run used Node 24.24.0, Playwright 1.62.1 and headless Chromium 141.0.7390.0 on Linux. It checked the first line, focus, keyboard access, evidence, alternatives, bookmarks, scrolling, Reply now, mixed language, long identifiers and Solo at widths from 320 to 980 pixels. It did not test a physical device or screen reader.
