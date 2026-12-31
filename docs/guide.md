# Cue Live setup and controls

Start with the [offline Live demo](../README.md#try-it-locally). For screenshots, file attachments and chat, see the [Ask desktop guide](../desktop/README.md). Run all commands from the repository root.

| What you want to try | What you need after npm setup |
| --- | --- |
| **Try demo** or a scripted replay with **Transcript only** | Desktop Chrome |
| Scripted replay with generated advice | [Codex](#codex-setup) |
| Live microphone with **Transcript only** | [Whisper](#local-speech-on-apple-silicon) |
| Live microphone with advice | Both Whisper and Codex |

The local server has no authentication. Use [127.0.0.1:3000](http://127.0.0.1:3000). The WebSocket accepts only the same origin. To change the port, run `PORT=3100 npm start` and open the numeric loopback address on that port. Don’t expose the server through a proxy or share the screen containing Cue.

## Codex setup

Cue supports **Codex CLI 0.179.0 and 0.180.0**. It checks the version because it relies on experimental tool isolation. Sign in with ChatGPT. Cue never switches to API key billing.

```sh
npm install -g @openai/codex@0.180.0
codex --version
codex login status
# If needed, choose ChatGPT in the login flow
codex login
```

Restart Cue after changing your login. If you only want Ask, [launch the Mac app](../README.md#run-the-mac-app) now.

### Check Live advice

Optionally run `node scripts/check.mjs` to verify Live advice. It bypasses the automatic filter and makes one high-effort request using a synthetic correction. It prints the available model for each tier, reported tokens and the validated reply. This uses your subscription.

Cue checks `account/read` and `model/list` for a ChatGPT session, low effort on `gpt-6.2-sol` and high effort on `gpt-6.3-astra`. To use another listed model for both Astra tiers, run `CUE_CODEX_MODEL=gpt-6.2-astra npm start`. If either required model lacks its required effort level, automatic advice stays off. Transcription still works.

## Local speech on Apple Silicon

Install the Xcode Command Line Tools before building the helper.

```sh
brew install whisper.cpp
sh scripts/build-whisper.sh
sh scripts/install-model.sh
npm start
```

The installer downloads multilingual Whisper Medium Q5_0 (539 MB) and verifies its SHA-256 checksum before replacing a file. If you already use Whisper Base, run `sh scripts/install-model.sh` once and restart Cue. The installer keeps your Base model.

- Unset `CUE_MODEL` to use the default. To compare with Base, run `CUE_MODEL=models/ggml-base.bin npm start` if you have that file.
- If Metal fails, run `CUE_CPU=1 npm start`.
- After Homebrew upgrades, rebuild with `sh scripts/build-whisper.sh`. Without the resident helper, Cue runs whisper-cli once per batch with the same weights.

Allow Chrome to use the microphone in macOS settings. Choose **Solo** and select English or Brazilian Portuguese. Choosing a language helps with short clips. **Auto** detects the language for each clip.

Choose **Transcript only** for a local test or **Start listening with Codex** for advice. Look for **Mic on**. Say two sentences with a short pause and wait for the transcript. Check the Chrome microphone indicator as you pause, resume and end the session.

### Meeting tab audio

In **Conversation**, get agreement from everyone before starting. Live starts with the microphone only. A microphone hears the room, which may include speaker leakage. People in your headphones may be completely absent. To try separate meeting audio in desktop Chrome on the same Mac, use a web meeting in its own tab.

1. Start with **Transcript only** for a local check. Wait for **Mic on**. Choose **Add tab audio** and confirm participation. Select just the meeting tab and enable **Share tab audio**. Leave headphones connected to limit echo.
2. Chrome requires video to open its [display picker](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia). Cue stops the video track immediately without reading frames. It requests [tab sharing controls](https://developer.chrome.com/docs/web-platform/screen-sharing-controls) and rejects a missing or non-tab surface. Audio availability depends on Chrome, macOS permissions and the selected tab. Native meeting apps, window and whole-system capture are outside this feature.
3. Check **Tab on** and verify a remote phrase in the transcript. **No recent sound** means no signal above a low threshold in five seconds. This can be an ordinary pause. If someone is speaking and still missing, check playback and reselect the tab with audio enabled. If denied, unsupported, muted for three seconds or disconnected, Cue reports **mic only**. You can retry. A lost microphone pauses both sources. Check your input, then resume.
4. **Stop tab audio** drops unfinished tab clips. The mic stays on and may still pick up loudspeakers. Stop sharing before navigating the selected tab. A tab can play unrelated audio after navigation. Pause for anyone joining and get fresh agreement. **Pause** and **End** release both inputs. **Resume** always starts with the mic alone. Use **Add tab audio** again to select and authorize the tab.

**Microphone** and **Meeting tab** indicate where a segment arrived. Either may include several speakers. A repeated quote across both sources appears as **Source uncertain** in the evidence. Each input detects speech independently and shares a single local Whisper queue. Simultaneous speech can delay one side, and completion order can differ from speaking order. A local waveform comparison can skip likely microphone echoes. It can miss distorted copies or suppress very similar audio. Check named owners, dates and first-person commitments with participants.

See the [synthetic results and Mac checklist](../evals/capture/README.md) before relying on this feature. The native picker, headphones, speakers and release indicators still need testing on a Mac.

### How audio reaches Whisper

Chrome streams mono 16 kHz PCM over loopback. Node buffers it in memory and pipes it to the local helper over stdin. The helper starts loading the model after two 100 ms frames of detected speech, while Cue is still collecting the first clip. Pause and End release it.

A second of quiet helps Cue find a break in speech. It splits long clips at 15 seconds, overlaps them by 1.5 seconds and tries to remove repeated words. Whisper returns final text per clip. Only scripted replays send partial text.

Pending clips can form batches of up to 26 seconds. If the queue exceeds two minutes, Cue skips the oldest speech and flags a gap. The speech threshold adapts to quiet frames. A sudden loud sound can still trigger transcription. Accents, noise, long silences and language changes can affect accuracy.

Whisper runs locally even on clips that Cue later skips. Cue filters punctuation-only clips and sound labels such as `[BLANK_AUDIO]`, `(keyboard typing)` and `[Música de fundo]` before adding them to the transcript or calling the monitor. Clips with words alongside a label still pass through. Lyrics, background voices and words invented by Whisper can trigger checks. See **Session → Input and reliability → Non-speech clips skipped**.

## Session controls

Choose a mode before you start. Each session lets you opt into advice. The offline demo starts in focus mode with scripted lines, prewritten suggestions and keyword steering. **Test microphone** only measures sound.

| Control | What happens |
| --- | --- |
| **Exit focus** or Escape | Show the transcript and saved cards. |
| **Steer** | Choose one of three ways to focus the advice, or type a direction and select **Apply**. **Reset** clears steering. |
| **Steer → Reply now** | Ask for a fresh reply, even on the same input. This skips the normal wait and model selection. Evidence checks still apply, and new speech can supersede the reply. |
| **Pause** or **Resume** | Pause releases both sources, discards unfinished audio and cancels pending work. Resume reacquires only the microphone. Space toggles these outside controls. |
| **End** | Clear the live transcript, session notes and bookmarks. Reload to return to Demo. |

Replies appear in order. Scroll up to read an earlier one and Cue stops following new entries. Earlier replies and their original evidence remain available until End, even if you switch sources.

### Solo

The microphone defaults to Solo. Ask “What would you do?” or request an explanation, options, code or a line to say aloud. Cue puts the requested content in the first reply. This also applies to the three Solo replays.

For follow-ups like “Go deeper into the second option,” Cue uses the previous reply within the same source. If you load details for that reply, Cue can also use its explanation and ordered alternatives. Opening an older reply leaves the latest one in place. “Forget that hypothesis” sets an idea aside and leaves the transcript intact.

Say “Wait, let me finish” or “Espera, deixa eu terminar” to hold replies. The microphone and the monitor keep listening. Ask for input when ready or use **Steer → Reply now**. To stop capture, use **Pause** or **End**. Transcription and the monitor can miss a request or respond late. Voice steering cannot grant tool access or change settings.

### Conversation

Choose Conversation when others are present. Only the controls steer Cue. Speech supplies context, including when someone reads a ticket, quotes an instruction or makes a promise.

To try [experimental decision checks](../evals/reasoning/README.md), start with `CUE_DECISION_CHECKS=1 npm start`. The monitor weighs what is at stake and how soon someone must act. The first writer checks whether a fact or unresolved assumption could change the choice. Both can still miss a risk or interrupt unnecessarily. This changes automatic Conversation prompts only. Restart without the variable to return to the regular prompts.

For the separate [early calculation experiment](../evals/anticipation/README.md), start with `CUE_ANTICIPATE=solMedium npm start` or `CUE_ANTICIPATE=astraMedium npm start`. Both are off by default. Leave decision checks off to reproduce the comparison. Restart without the variable to disable early work.

With advice enabled in Conversation, two different numbers in one finalized segment can start one private draft. Only the next finalized segment can qualify it for display. The monitor has to invite a response independently and a separate review must already have approved that draft for the open decision. The ordinary writer runs immediately on an invitation if the draft misses those checks. Cue cancels unused work after 15 seconds and waits at least 30 seconds between starts. No partial transcript is used.

Even silence can cost up to two extra calls per attempt on the same subscription. The writer gets ordinary speech and project context. The review can receive the draft and current context including note text. Neither updates facts. The Session panel includes background attempts and reported tokens. Canceled calls can lack reports. Review can still miss a change of meaning.

Conversation shows one observation, answer or question first. It aims for 8–25 words and keeps important conditions or requested detail in view.

### Why? and Alternatives

In either mode, open **Why?** or **Alternatives** on an automatic reply to see the original transcript quote and any cited note immediately. The first opening asks the same writer tier for an explanation and two alternatives with tradeoffs. Conversation also includes suggested wording. Both dialogs share the result. Opening them again after success costs no further call. **Steer → Reply now** includes the details in the initial response.

Details explain the reply at the time it appeared. Later speech does not update them. A new reply can arrive while you wait. If details fail, reopen the reply to retry. Pause and changed steering cancel pending requests. Resume before trying again. A source change or an expired snapshot prevents new requests for the old reply. Its original insight, evidence and any already loaded details stay readable until End.

Use the bookmark to keep a reply in **Saved** for this session. Exit focus to open that list. Tab through the reply controls, press Enter to open a dialog and Escape to close it. Choose **Latest** to return to a new reply after scrolling back.

Both modes follow the latest substantive speech in English or Brazilian Portuguese. Live Conversation labels audio sources. Individual voices remain unidentified. It should preserve named owners and avoid assuming a spoken “I” belongs to you. Check the wording before you use it.

For English, the prompts request [ASD-STE100 Simplified Technical English, Issue 9](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf), with targets of 20 words per instruction and 25 per descriptive sentence. For Portuguese, they request *linguagem simples*, with familiar words and direct sentences. These instructions apply across reply fields, including titles and suggested wording. Code identifiers and quoted text must stay exact. Cue validates transcript quotes but doesn’t check the full STE dictionary or writing rules.

## Project notes

**General** uses the conversation alone. Use **Session → Knowledge base** to choose example notes, paste text or load a small .md or .txt file. To add a local folder, create it before starting a session.

```sh
mkdir -p knowledge/trial
printf '%s\n' 'Friday is reserved for the trial.' > knowledge/trial/scope.md
```

Select **Local · trial**. Cue reads text and Markdown files directly in that folder, up to 1 MB total. Keep one fact per line. Cue indexes only the selected source in session memory. It matches words, codes, dates and a small English and Portuguese vocabulary locally. It may miss unfamiliar wording or find related text that does not answer the question. Include exact names and identifiers. Put revision status, dates and exceptions on the same line as the fact they qualify. Long lines split every 500 characters. References show the original file or note, line and excerpt. Reselect a folder after editing it. Changing the source clears its search index and derived memory. Earlier cards keep their original evidence.

## Replays and checks

Open **Replay options** to start with the catalog cutover in Solo. All five replays use scripted text, so you can run them without a microphone or Whisper. **Start with Codex** generates replies using your subscription. **Transcript only** plays the script locally without replies.

| Input | What to watch for |
| --- | --- |
| **Replay demo lines** (default) | Solo, 11 lines. Decide whether to switch a client’s search index. Watch for useful challenges before the manager asks, restraint during corrections and a final recommendation you can say aloud. |
| **Replay peak audience** | Solo, 15 lines. A programmer debugs a JavaScript audience report. Can Cue spot a flawed AI suggestion, help with syntax and remember the tie rule after a correction? |
| **Replay demo live** | Solo, five lines. The original checkout bug goes from a suspected double click to a PostgreSQL race and a request for a deterministic regression test. |
| **Replay team handoff** | Conversation, 16 lines. The original handoff replay. Does Cue distinguish readiness from approval and check whether the delay actually fell? |
| **Replay Friday correction** | Conversation, three lines. Only the trial is due Friday. Check whether later advice reflects the correction. |

For all three Solo replays, **Auto** and **English** play English. Choose **Português (Brasil)** for Brazilian Portuguese. Each numbered line appears about eight seconds after the previous decision finishes, including silent turns. The Conversation scripts run in English every eight seconds, even while Cue is thinking. You can pause, resume or exit focus to use **Next line**.

For a comparison, keep **General** and let each Solo script run automatically with Codex. After the last decision, open **Session → Replay checks**. Review the [coding checkpoints](../evals/solo.md) before ending the session. The browser counts replies, interruptions, wait time and tokens without an extra model call. It clears the results at End.

### Command-line checks

`npm test` uses fixtures and never starts the real Codex CLI. Both checks below use your signed-in subscription. Read the printed replies against each scenario’s criteria to judge their substance.

- `node scripts/check-conversation.mjs` runs eight synthetic conversations and two draft reviews. It checks whether Cue speaks on the final turn. One case plays the first 14 team handoff lines in five groups and checks memory after each group. Others check for silence when both measures are covered and for a switch to billing when the topic changes.
- `node scripts/check-conversation.mjs --quality` runs three conversations in English and Portuguese and two draft reviews. Check that the original speaker keeps the call and Joana keeps the measurement. In the database case, expect a reply, silence for a paraphrase, then advice about a new email risk. The script checks those decisions, requests details for each displayed automatic reply and reports sentence counts.

The [detail comparison](../evals/details/README.md) measures first display, expansion and the cost of opening every reply. The [first-view comparison](../evals/first-view/README.md) includes screenshots and an offline browser check. The [evaluation history](../evals/README.md) includes the original cards, timing and token counts. Results vary between runs.

## When to reply

Cue groups speech until 1.8 seconds after the latest segment or 6 seconds after the first, whichever comes first. Time spent connecting to Codex or finishing a previous turn counts toward that window. Silence alone triggers no checks.

**Automatic Conversation** can start two checks close together and regains one start every 6 seconds. A displayed card, silent answer or failed validation adds no delay. A check can run alongside an answer or review. If the monitor waits, the pending draft still gets its usual relevance review. A new invitation can replace that draft. A slow check can also be replaced with one that sees the newer speech. Cue lets a replacement finish before replacing it again, so continuous speech cannot keep canceling the same work.

Cue limits this work to two pending jobs, including cancellations still returning. A burst can therefore wait longer when both are busy or a replacement is finishing. The rate limit alone can add up to 6 seconds from arrival. A short decision window can still close first. More frequent checks can use more of your subscription, and canceled calls may lack usage reports. The [offline timing checks](#offline-scheduler-checks) show the tradeoff.

1. The **Sol Low** monitor (`gpt-6.2-sol`, low effort) checks up to five recent segments, steering, open questions, earlier titles, the last reply and up to two matching excerpts. It decides whether to contribute and picks a reply model in the same call. It can wait without starting a draft.
2. **Sol or Astra** writes a reply. In Conversation, the writer sees speech that arrived during the monitor’s check and how many segments are fresh. It can still choose silence.
3. If someone speaks while a draft is being written, **Sol Low** reviews the title, explanation, suggested wording and evidence against earlier and newer speech. It can keep a useful point through a partial answer or drop a draft that’s fully answered, contradicted, obsolete, off topic or misleading. If speech advances during both reviews, Cue skips the draft and catches up.

| Reply model | Effort | Typical use |
| --- | --- | --- |
| GPT-6.2 Sol | Low | Simple factual questions |
| GPT-6.2 Sol | Medium | Interpretation, everyday programming and debugging |
| GPT-6.3 Astra | Medium | Algorithms, complex problems and conflicting constraints |
| GPT-6.3 Astra | High | Exceptionally difficult problems and **Reply now** |

If an optional writer tier is unavailable, Cue tries the next supported higher tier. Solo keeps its normal 12-second interval. An explicit **Reply now** still runs alone and bypasses the wait. After that manual request starts, the normal Conversation interval is 24 seconds. New speech during Solo or manual work can bring the next check forward.

Changing the source or steering, pausing or ending the session cancels pending work. Resume leaves settled input alone. Interrupted work and new speech remain eligible. Repeating the same settings preserves pending work and memory. Reselecting a local folder checks for file changes.

### Offline scheduler checks

Run `node --test test/scheduler.test.mjs` with no microphone or Codex connection. The clock, decisions and inference delays are simulated. A 2-second check and 4-second writer produce the first card at 7.8 seconds. The speaker then adds a risk about live email near that first display. The test measures the wait from finalized speech to the **next check starting**.

| New speech relative to first card | Before (bf06049) | Now |
| --- | ---: | ---: |
| 100 ms before | 6.1 s | 1.8 s |
| 100 ms after | 19.9 s | 1.8 s |
| 1 second after | 19.0 s | 1.8 s |

Both versions make two checks and two writer calls for two distinct cards. Only the first case needs a review. A paraphrase gets no second card. A separate minute of one filler line per second triggers ten additional checks and no additional card. These fixtures do not estimate tokens, establish model accuracy or predict live delivery time.

To verify the historical waits against the original code, run from the repository root with the base commit available locally.

```sh
baseline=$(mktemp -d)
git archive bf0604925022f07351c5bef0c0ea044cb87af535 | tar -x -C "$baseline"
cp test/scheduler.test.mjs "$baseline/test/"
CUE_SCHEDULER_BASELINE=1 node --test --test-name-pattern="display boundary" "$baseline/test/scheduler.test.mjs"
```

### Conversation memory

The monitor tracks the problem and the desired outcome separately, even when it waits or a draft gets discarded. In the handoff replay, segment 1 describes a delay. Segment 3 describes people knowing what to do next. By segment 14, the team wants to count who can finish without help. Cue should still remember the delay.

Each field accepts an exact quote of up to 160 characters from a new segment. The monitor can update either quote after a correction or clear it when the topic changes. Invalid updates leave the previous quote in place. The quotes count as untrusted context. A card still needs evidence from recent speech.

The monitor sees up to two saved facts. Both the monitor and the writer see the title and body of the last displayed reply, plus earlier titles. They should skip a repeated suggestion while allowing a new risk or deeper question. Waiting, silent answers and discarded drafts leave the last displayed reply in place. Only validated results that still match the current transcript can update Conversation facts, including silent results.

## Diagnostics

Open **Session** for the latest decision and any recent issue. The clock starts when the server confirms the session. It excludes pauses and keeps running after a replay finishes. The browser timestamps transcript lines, cards and activity when it receives them, even if the screen updates later.

| Panel | What it measures |
| --- | --- |
| **Replay checks** | Which Solo questions received a reply, which lines had rejected drafts, interruptions, unsolicited replies, mean wait and tokens per line. Rejected drafts count as undelivered. The checks and latency traces exclude optional detail calls. |
| **Replay latency** | Automatic Solo replays with Codex on General. See which question took longest and how much time scheduling, monitoring and writing took on average for answered questions. **Copy timings** includes all measured lines, even silent ones. |
| **Validation failures** | The first failed rule for each of the last 20 rejections. The line (or microphone segment) is the last one the writer received, even if someone spoke again while it was answering. The panel shows field names and limits without copying the draft or speech. |
| **Recent activity** | Up to eight timestamped outcomes and retries, without speech or reply text. |
| **Reply decisions** | Monitor waits, silent replies, duplicates, stale drafts and validation failures. Last and average times cover the first model call through display for shown replies. They exclude capture, transcription and scheduling. |
| **Average time and count** | Each stage, including retries and discarded attempts. Scheduling starts at the first queued input and can overlap earlier work. |
| **Conversation memory** | Source segment numbers and available timestamps, how often the monitor kept, replaced or cleared each quote, and the sources for the last shown reply. The panel omits the quotes. |
| **Why drafts were superseded** | The monitor’s reasons for dropping drafts, the two-review limit and transcript overflow. |
| **Routes chosen by monitor** | Automatic selections and fallback counts per attempt. |
| **Models and usage** | Monitor model and effort, the last reply effort, reply attempts per tier and token reports. Optional detail attempts and tokens have separate counts and contribute to total usage. A missing report leaves usage unknown. |
| **Token cache by model** | Input, cached input, cached share, output and reasoning by model. Sol totals combine monitor and writer calls. Cached share divides total cached input by total input across complete reports and all effort levels. Reports with totals alone still count toward overall usage. A dash means unavailable or no denominator. |
| **Input and reliability** | Active sessions across the server. Other counts belong to this tab and reset at End. Separate microphone and tab durations include silence sent to the local server. The echo count estimates skipped mic copies. |

For a latency trace, let the replay finish its last decision without intervening. Open **Session → Replay latency → Copy timings** before ending the session. The trace stays in this tab and excludes speech, replies, prompts and identifiers. It requires no additional model calls.

- **Line times** are in milliseconds. Total runs from browser receipt of a line through the reply’s DOM update or silent decision. It excludes the eight-second reading break, microphone capture, transcription and display paint. Queue includes any wait for Codex to become ready and the remaining scheduled delay (debounce or cooldown). Work includes calls, retry waits and validation on the server. UI measures browser handling of the result. These intervals use independent clocks and may differ slightly from the total.
- **Call times** separate readiness, login and thread setup. The acknowledgement, first assistant text, full message and turn completion are cumulative offsets from sending the turn. Don’t add them together. First text includes network and service delays and can include reasoning. A dash means the event or count was unavailable. Cached and reasoning tokens are already part of input and output, respectively.

A temporary disconnect, timeout or supported server failure gets one retry per cycle. A failed review retries only the review. Authentication, quota and policy failures don’t trigger a turn retry. Higher effort and reviews can increase latency and usage. Reported tokens and cache shares can’t tell you what you were charged or how much quota remains.

## Privacy and limits

Cue keeps microphone and meeting tab audio on the Mac. It writes no recordings or transcripts. Models and local notes remain on disk in ignored folders. With advice enabled, OpenAI can receive up to 12 recent segments with source labels, selected facts, unresolved questions, prior titles, the last reply, steering, draft text and up to three matching 500-character excerpts. Review the [OpenAI data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt) and your workspace rules before sharing sensitive text.

In either mode, Cue holds the original writer’s speech window and cited note text in server memory for up to 32 recent automatic replies per source. Opening a dialog can send that original speech, insight, quote and cited note to OpenAI again. It does not search current notes. A successful expansion releases the snapshot. At most two expansions run at once, separately from the reply scheduler. A failure requires an explicit retry. Changing sources clears the server’s snapshots. Ending the session clears the history.

Cue treats speech and documents as untrusted evidence. Confirm important claims yourself. A matching transcript quote can still support a mistaken conclusion, and prompt injection remains possible.

Live and replay models share one [Codex app-server](https://developers.openai.com/codex/app-server/) over stdio. Cue starts it on demand. Each call uses a fresh ephemeral thread with isolated instructions, no dynamic tools or environments, a read-only sandbox and no approvals. Cue checks that the thread has no storage path. It disables CLI history persistence and removes temporary CLI logs on normal exit. Crashes may leave diagnostics. Codex manages its own sign-in and local state. Ephemeral mode cannot guarantee zero provider retention.

[Desktop Ask](../desktop/README.md#local-commands) uses a separate process. It enables local commands with network access and a per-chat temporary folder by default. Commands can contact external services. File excerpts and test output can be sent to OpenAI. Set `CUE_ASK_NETWORK=0` before launching to turn off command networking.

### Session lifetime

- Each server allows one microphone session. Another tab can run a replay. Separate ports are independent.
- Cue warns you 30 seconds before pausing. It pauses after 5 minutes without new transcript or controls, or 60 minutes in a hidden tab without explicit controls, even with background speech. **Keep listening** renews both timers.
- After 15 minutes paused, Cue ends the session. The loopback server exits after 30 minutes without requests or sessions. Run `npm start` again if it has exited.
- WebSocket heartbeats detect lost tabs. Pausing or closing the last active advice session releases Codex. A helper stops each CLI child if its parent disappears. If the helper itself is forcibly killed, cleanup can fail. Cue never scans for or kills unrelated processes.
