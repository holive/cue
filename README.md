# Cue

A private, silent thinking partner for working alone or talking with others. Cue never speaks, posts to a call or labels speakers on a mixed microphone.

[See what Cue said in seven replays of the same conversation](evals/README.md), including where it missed the point and how long replies took.

## Run

Use Node 20+ (tested on 26.7), npm and desktop Chrome. From this directory:

```sh
npm ci
npm test
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Use `PORT=3100 npm start` for a different port. Use the numeric loopback address. The WebSocket accepts the exact same origin only. This is a personal app without local authentication. Don't expose it through a proxy or share the screen containing Cue.

- **Try demo** starts in focus mode with prewritten lines, suggestions and keyword steering. After npm setup it works offline without a microphone, Codex or Whisper. Test microphone just measures sound.
- **Start listening with Codex** starts microphone capture. **Transcript only** keeps processing local. **Replay options** opens the scripted inputs. Advice is opt-in for each session. Exit focus shows the transcript and saved cards. Space pauses or resumes outside controls, Escape exits focus. The three buttons and Apply steer subsequent advice. Reset clears steering.
- **Pause** releases the input, discards unfinished audio and cancels pending work. Resume reacquires the microphone. **End** clears Live transcript, notes and bookmarks. Reload returns to Demo.

## Solo and Conversation

Cue defaults to **Solo** for the microphone. Think aloud, describe a problem or read a ticket. Cue responds directly. Ask “What would you do?” or “Go deeper into the second option.” Cue sends the previous reply and its two alternatives for follow-ups within the same source. “Forget that hypothesis” asks it to set aside the idea. It does not delete the transcript.

Say “Wait, let me finish” or “Espera, deixa eu terminar” to hold replies. Continue explaining and ask for input when ready. The mic and Luna monitoring remain active while waiting. **Steer → Reply now** also releases the hold. Use Pause or End to stop capture. Voice interpretation depends on transcription and Luna, so there can be delays or misinterpretations. Models are instructed to treat quoted tickets, documents and logs as evidence. Voice steering cannot grant tool access or change settings.

Choose **Conversation** when others are present. Only explicit controls steer this mode. It includes suggested wording and is the default for the original demo lines and Friday replay. Pick the mode before starting a session.

## Replay demo live

Choose **Replay options → Replay demo live**. The mode switches to Solo. Auto or English plays the English script. Select Português (Brasil) to play it in Portuguese.

The programmer reads a duplicate-order ticket, asks for time to check logs, rules out a double click and investigates a PostgreSQL concurrency bug. The final question asks for a deterministic regression test. The five lines are scripted text. No microphone or Whisper is needed.

**Start with Codex** uses your subscription for real Luna decisions and Sol or Astra replies. Each line appears in the main log. The next line follows about eight seconds after processing finishes, including when Luna waits. **Transcript only** plays the same lines locally without model requests or simulated replies. Pause and Resume work during replay. Exit focus for Next line. The final results remain available until End or session expiry.

## Replies and diagnostics

Choose **Start listening with Codex**. The model contributes automatically, including during a monologue or when nobody asks a question. The main pane is a chronological log of its replies. It follows new entries unless you scroll up to read earlier ones. Each reply includes the model’s take and reasoning, followed in Conversation by **You could say**. It follows the latest substantive speech in Brazilian Portuguese or English. The interface stays in English. Previous replies remain timestamped history until End, including when you change sources. Choose **Transcript only** for local input without inference. Choose **Session → Knowledge base** to switch sources. Open **Steer** for optional controls. The three steering buttons change the focus. Reset restores direct replies. **Steer → Reply now** requests an immediate fresh response to the available transcript and bypasses the ordinary cooldown. It uses the same privacy, evidence and freshness checks. New speech can still supersede an answer. Silence is allowed for automatic checks.

In Solo and Conversation, Cue asks both reply models to follow [ASD-STE100 Simplified Technical English, Issue 9](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf) for English replies. Instructions have a target limit of 20 words. Descriptive sentences have a target limit of 25 words. For Brazilian Portuguese, Cue asks for *linguagem simples* with short sentences, direct word order and familiar words. These instructions cover the title, explanation, **Why?**, **Alternatives** and **You could say**. Code identifiers and transcript quotes must stay exact. Cue checks quotes against the transcript. It does not verify full compliance with the STE dictionary or writing rules.

Open **Session** to see what Cue is doing, the latest decision and any recent issue. **Recent activity** lists up to eight timestamped outcomes and retries without recording speech or reply text. **Reply decisions** separates Luna waits, silent responses, duplicates, outdated drafts and validation failures. Last and average reply times measure the interval from the first model request to display for shown replies. This excludes capture, transcription and scheduling. **Average time and count** measures each model attempt separately, including retries and discarded work. Scheduling wait starts at the first queued input and can overlap the preceding job. **Why drafts were superseded** separates Luna’s reasons from the review limit and transcript overflow.

The session clock starts when the server confirms the session. It counts active time across delayed screen updates and excludes pauses. Transcript lines, replies and activity use the time the browser receives each event. The clock continues after replay finishes until you pause or end the session.

**Models and usage** shows reported tokens and how many calls provided a report. Attempts include retries. Missing token counts are unknown. These counts cannot establish charges or remaining quota. **Input and reliability** includes active sessions on this server. Other counts are local to the tab and reset at End. Microphone duration measures audio sent to the local server, including silence. A transient disconnect, timeout or supported server failure gets one automatic retry. Authentication, quota and policy failures don't trigger a turn retry.

- One microphone session per server. Another tab can run replay. Separate ports are independent.
- Cue warns 30 seconds before pausing after 5 minutes without new transcript or controls, or 60 minutes in a hidden tab without explicit controls even with background speech. Keep listening renews both timers. After 15 minutes paused, Cue ends the session. The loopback server exits after 30 minutes without requests or session connections. Run `npm start` again if it has exited.
- WebSocket heartbeats detect lost tabs. The last active advice session pausing or closing releases Codex. A small helper owns each CLI child and stops it if the parent disappears. This protects against a server crash, but cannot guarantee cleanup if the helper itself is forcibly killed. Cue never scans for or kills unrelated processes.

## Local speech on Apple Silicon

```sh
brew install whisper.cpp
sh scripts/build-whisper.sh
sh scripts/install-model.sh
npm start
```

Cue defaults to multilingual Whisper Medium Q5_0 (539 MB). If you already use Whisper Base, run `sh scripts/install-model.sh` once and restart Cue. The installer verifies the SHA-256 checksum before replacing a file. It keeps your old Base model. The same weights work with the resident helper and whisper-cli.

Unset `CUE_MODEL` to use the default. For a comparison with the previous model, run `CUE_MODEL=models/ggml-base.bin npm start` if you have that file. Use `CUE_CPU=1 npm start` if Metal fails.

Choose **Mode → Solo**, select Brazilian Portuguese or English for best short-clip results, then Start. Auto detects language per clip. Allow Chrome in macOS microphone settings. Look for **Mic on**. Try speaking two sentences with a short pause, then wait for transcription. Check Pause, Resume and End against the Chrome microphone indicator.

Chrome streams mono 16 kHz PCM over loopback. Node buffers in RAM and pipes PCM to the local Whisper helper via stdin. One second of quiet hints at a boundary. Long speech splits at 15 seconds with 1.5 seconds of overlap and approximate word deduplication. Whisper emits final text per clip. Partial events are currently replay-only. Pending clips batch up to 26 seconds. Beyond two minutes of queued audio Cue skips oldest queued speech and flags a gap. Noise, accents, long silence and language switches can cause errors. The speech threshold adapts to quiet frames. Sudden loud noise can still trigger transcription. The helper starts loading the model after two 100 ms frames of detected speech, while Cue is still collecting the first clip. Pause and End release it. Rebuild after Homebrew upgrades with `sh scripts/build-whisper.sh` (requires Xcode Command Line Tools). Without the helper, Cue uses whisper-cli per batch.

## Optional advice

Cue supports **Codex CLI 0.179.0 and 0.180.0** and requires ChatGPT sign-in. The version guard protects the experimental isolated-tool configuration. If needed:

```sh
npm install -g @openai/codex@0.180.0
codex --version
codex login status
# If needed, choose ChatGPT in the login flow
codex login
node scripts/check.mjs
```

The check prints the available route for each tier, bypasses the automatic filter and makes one real high-effort reply request with a synthetic correction and prints reported tokens and the validated result. Cue checks account/read and model/list for high effort on both gpt-6-luna and gpt-6.3-astra. To explicitly choose another listed model use `CUE_CODEX_MODEL=gpt-6.2-astra npm start`. The override replaces Astra in both Astra tiers. Cue never switches to API key billing. Restart Cue after changing login. If advice fails, the transcript remains usable.

**Quick replay** — choose Live → Replay Friday correction → Start with Codex, then leave it alone. Speech advances every eight seconds. Allow time for the model to respond to the correction. Earlier replies remain visible as history. The new answer should reflect that only the trial is due Friday. Why? includes transcript evidence. Alternatives gives two tradeoffs. Silence is valid. Choose Transcript only for a fully local replay. `npm test` uses fixtures and never starts the real Codex CLI.

## Knowledge, usage and privacy

General uses conversation only. Select example notes, paste text, load a small .md or .txt file, or create a directory before starting a session:

```sh
mkdir -p knowledge/trial
printf '%s\n' 'Friday is reserved for the trial.' > knowledge/trial/scope.md
```

Select **Local · trial**. Direct text/Markdown files only, 1 MB total per folder. Keep one fact per line. Retrieval ranks shared words locally and may miss synonyms. References display the actual file or note, line and excerpt. Switching sources drops derived memory. Previously saved cards keep their original evidence.

With advice enabled, OpenAI receives up to 12 recent segments, bounded facts, unresolved questions, previous suggestion titles, the last displayed reply, steering, and up to three matching 500-character excerpts. No audio leaves the Mac. The model treats speech and documents as data. Check suggestions against evidence, as exact quote validation cannot guarantee sound reasoning or eliminate prompt injection.

Live skips punctuation-only clips and recognized sound labels such as `[BLANK_AUDIO]`, `(keyboard typing)` and `[Música de fundo]` before updating the transcript or contacting Luna. See **Session → Input and reliability → Non-speech clips skipped**. Whisper still runs locally on those clips. Cue keeps clips with words alongside a sound label. Lyrics, background conversations and invented words can still trigger checks.

## Conversation memory

In Conversation, Cue answers open questions and looks for one new point that could change a decision or action. Luna can wait when someone has already answered or taken responsibility. The reply model also sees how many recent segments arrived since the previous check, including speech during the current check. It can stay silent if the speakers have since resolved the question. A new constraint or a deeper follow-up can still warrant a reply.

During the same check, Luna can remember two things independently, even when it waits or a draft is discarded. The **problem** describes what is going wrong. The **desired outcome** describes what people want to happen. Luna should keep both in mind when speakers discuss an obstacle such as a pending approval. It can update either one after a correction and drop obsolete information when the subject changes.

Cue accepts an exact quote of up to 160 characters from a new segment for each field. Later checks and replies receive them as untrusted context. A card still needs evidence from recent speech. Changing sources or ending the session clears both.

**Session → Conversation memory** shows each quote’s segment number, its timestamp while available in the transcript, and how often Luna kept, replaced or cleared it. Invalid updates leave the stored quote alone. The last reply row identifies which segments supplied context for that reply. Diagnostics omit the quotes. In the full demo, look for the delay problem from segment 1 and the desired outcome from segment 3 to survive through the proposed success measure in segment 14.

Luna sees up to two saved facts. Both Luna and the reply model receive the title and explanation of the last displayed reply, plus earlier titles. They compare the action and reason with what has already been said. A restatement should get silence. A new risk or a deeper question can justify another reply. Waiting, silent answers and discarded drafts leave the last displayed reply in place. Only validated results with a current transcript can update Conversation facts, including silent results.

Conversation has no speaker labels. Cue should preserve named owners and avoid assuming a spoken “I” belongs to you. It aims for one or two sentences of explanation and one natural line under **You could say**. Open **Why?** for more detail. These are model instructions. Check the wording before using it, especially when someone has promised to do something.

Run **Replay demo lines** in Conversation with General selected. Check whether Cue distinguishes being ready from having approval, avoids proposing a new date without a basis, and moves on once someone volunteers to check the calendar. When the team proposes finishing without help, look for a way to measure whether handoff delays also fell. The replay uses real model calls and results can vary.

Run `node scripts/check-conversation.mjs` with Codex signed in to check eight synthetic conversations and two draft reviews. One case replays the first 14 demo lines in five groups. It checks the source segments after each group, including the approval discussion. Two other cases check for silence when both measures are covered and a change of memory when the speakers switch to billing. The script checks whether Cue speaks on the final turn of each case. Read the printed replies against the criteria to judge their substance. This optional check uses your subscription and runs separately from `npm test`.

For a focused check, run `node scripts/check-conversation.mjs --quality`. It uses three synthetic conversations in English and Portuguese and two draft reviews. Check that the wording leaves a call with its original speaker and a measurement with Joana. In the database example, expect a reply, silence for a paraphrase, then a reply about a new email risk. The script checks those decisions and reports sentence counts as a reading aid. It uses the same Codex sign-in and consumes subscription usage.

## Two-model workflow

Luna always uses **high** reasoning effort. Sol uses **low** or **medium** and Astra uses **medium** or **high**. They share one lazy [Codex app-server](https://developers.openai.com/codex/app-server/) over stdio. Every call gets a fresh ephemeral thread with isolated instructions, no dynamic tools, no environments, read-only sandbox and no approvals. Cue checks that the thread has no storage path. If either model lacks high effort, automatic replies stay off. The transcript remains available.

1. **GPT-6 Luna** checks up to five recent segments, current steering, open questions, the last reply, earlier titles and up to two matching excerpts. In one decision it chooses whether to contribute and, if so, which model and effort to use. It can wait without invoking a reply model. Cue groups transcript segments until 1.8 seconds after the latest segment or 6 seconds after the first, whichever comes first. Time spent waiting for Codex to connect or finish a previous turn counts toward that window. Checks still follow the usual cooldown, normally 12 seconds or more. Silence alone triggers no checks.
2. **GPT-6.2 Sol** handles simple objective questions at low effort and interpretation or routine programming at medium. **GPT-6.3 Astra** handles algorithms and complex problems at medium. Luna reserves Astra high for exceptionally difficult work. When a tier is unavailable, Cue uses the next supported higher tier from the Codex model list. Both reply models can choose silence. Conversation keeps the selected route and uses the latest speech when input arrives during classification. **Reply now** bypasses classification and uses Astra high. After a reply attempt starts the normal interval is 12 seconds in Solo and 24 seconds in Conversation, with earlier catch-up for speech that arrived during the request.
3. **Luna** checks the draft against newer speech only if the conversation moved forward during generation. It receives the candidate title, explanation, suggested wording, evidence, prior context and new speech. In Conversation it favors useful drafts through elaboration. It can drop a point that is fully answered, contradicted, obsolete, off topic or misleading. If the discussion advances during both review attempts, Cue skips the unverified reply and catches up. Changes to the source or steering, Pause and End invalidate pending work.

Resume skips input that already received a decision. Interrupted work and new speech remain eligible. Repeating the same steering or selecting the same notes preserves pending replies and memory. Selecting a local folder again checks for file changes. Use **Reply now** for another answer to the same input.

**Session → Token cache by model** shows input, cached input, cached share, output and reasoning for each model used in the session. The percentage divides summed cached input by summed input across complete reports, combining effort levels within each model. Total-only reports still count in overall usage. A dash means the metric is unavailable or the percentage has no input denominator. These figures measure token reuse and cannot establish subscription savings.

**Session → Routes chosen by Luna** counts automatic selections and capability fallbacks per attempt. **Models and usage** shows Luna's effort, the latest reply effort and attempt counts for each of the four routes. Diagnostics separates monitoring checks, waits, relevance reviews, reply attempts and reported usage by model. A transient failure retries the failed stage once per cycle. A failed review never triggers a fresh reply call just to repeat the review. Model decisions can be wrong. High effort and extra review calls can increase latency and usage. No savings or quota are assumed.

Cue writes no recordings or transcripts. Models and local notes remain on disk in ignored folders. CLI history persistence is disabled and temporary CLI logs are removed on normal child exit. Crashes may leave diagnostics. Codex still manages its own sign-in and local state. Ephemeral mode does not guarantee zero provider retention. Review [OpenAI data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt) and your workspace rules before sharing sensitive text.

DM Sans is bundled under the [SIL Open Font License](public/OFL.txt).
