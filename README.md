# Cue

A private, silent second opinion for in-person conversations. Cue never speaks, posts to a call or labels speakers on a mixed microphone.

## Run

Use Node 20+ (tested on 26.7), npm and desktop Chrome. From this directory:

```sh
npm ci
npm test
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Use `PORT=3100 npm start` for a different port. Use the numeric loopback address. The WebSocket accepts the exact same origin only. This is a personal app without local authentication. Don't expose it through a proxy or share the screen containing Cue.

- **Demo** starts in focus mode with prewritten lines, suggestions and keyword steering. After npm setup it works offline without a microphone, Codex or Whisper. Test microphone just measures sound.
- **Live** opens an input picker. Choose the microphone or either replay. Advice is opt-in for each session. Exit focus shows the transcript and saved cards. Space pauses or resumes outside controls, Escape exits focus. The three buttons and Apply steer subsequent advice. Reset clears steering.
- **Pause** releases the input, discards unfinished audio and cancels pending work. Resume reacquires the microphone. **End** clears Live transcript, notes and bookmarks. Reload returns to Demo.

## Local speech on Apple Silicon

```sh
brew install whisper-cpp
mkdir -p models
curl --fail --location https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin -o models/ggml-base.bin
shasum models/ggml-base.bin
npm start
```

Tested with whisper.cpp 1.9.6 and multilingual base (~148 MB, SHA-1 `465707469ff3a37a2b9b8d8f89f2f99de7299dac`). Use `CUE_MODEL=/absolute/path/to/ggml-small.bin npm start` for another multilingual weight or `CUE_CPU=1 npm start` if Metal fails.

Choose **Live → Live microphone**, select Brazilian Portuguese or English for best short-clip results, then Start. Auto detects language per clip. Allow Chrome in macOS microphone settings. Look for **Mic on**. Try speaking two sentences with a short pause, then wait for transcription. Check Pause, Resume and End against the Chrome microphone indicator.

Chrome streams mono 16 kHz PCM over loopback. Node buffers in RAM and pipes WAV to whisper-cli via stdin. One second of quiet hints at a boundary. Long speech splits at 24 seconds with 1.5 seconds of overlap and approximate word deduplication. Whisper emits final text per clip. Partial events are currently replay-only. Pending clips batch up to 26 seconds. Beyond two minutes of queued audio Cue skips oldest queued speech and flags a gap. Noise, accents, long silence and language switches can cause errors. A new recognizer process loads per batch.

## Optional advice

Cue checks the installed **Codex CLI 0.179.0** protocol and requires ChatGPT sign-in. The version guard protects the experimental isolated-tool configuration. If needed:

```sh
npm install -g @openai/codex@0.179.0
codex --version
codex login status
# If needed, choose ChatGPT in the login flow
codex login
node scripts/check.mjs
```

The check makes one real request with a synthetic correction and prints reported tokens and the validated result. Cue checks account/read and model/list for gpt-6.3-astra. To explicitly choose another listed model use `CUE_CODEX_MODEL=gpt-6.2-astra npm start`. No automatic model or API key fallback. Restart Cue after changing login. If advice fails, the transcript remains usable.

**Quick replay** — choose Live → Replay Friday correction → Use Codex advice → Start. Exit focus and press Next line twice within four seconds. Apply “Challenge my assumptions about the deadline”. Expect only the trial to be due Friday. A useful card might ask whether Friday means launching the trial or having results. Why? includes transcript evidence. Alternatives gives two tradeoffs. Silence is valid. Replay automatically advances every eight seconds. Leave advice unchecked for a fully local transport test. `npm test` uses fixtures and never starts Codex.

## Knowledge, usage and privacy

General uses conversation only. Select example notes, paste text, load a small .md or .txt file, or create a directory before starting a session:

```sh
mkdir -p knowledge/trial
printf '%s\n' 'Friday is reserved for the trial.' > knowledge/trial/scope.md
```

Select **Local · trial**. Direct text/Markdown files only, 1 MB total per folder. Keep one fact per line. Retrieval ranks shared words locally and may miss synonyms. References display the actual file or note, line and excerpt. Switching sources drops derived memory. Previously saved cards keep their original evidence.

With advice enabled, OpenAI receives up to 12 recent segments, bounded facts, unresolved questions, previous suggestion titles, steering, and up to three matching 500-character excerpts. No audio leaves the Mac. The model treats speech and documents as data. Check suggestions against evidence, as exact quote validation cannot guarantee sound reasoning or eliminate prompt injection.

Node starts one lazy stdio [Codex app-server](https://developers.openai.com/codex/app-server/). Each request uses a fresh ephemeral thread, no dynamic tools, isolated instructions, no environments, read-only sandbox and no approvals. Cue checks the returned thread has no storage path. Cue normally waits for 4.5 seconds of settled text (at most 12 seconds of batching) and spaces checks 45 seconds apart. One speech update can join an active turn. If it misses the turn or speech advances again, Cue discards the outdated answer and allows one catch-up after 12 seconds from the previous start per interval. Source and direction changes cancel pending work. A countdown shows queued checks. “No suggestion this time” means the model chose silence. Review previous suggestion reopens the last card after the transcript advances. Rapid speech may still delay a current card. Reported token totals cover completed responses when available. Interrupted work can still consume usage. No quota or cost is inferred.

Cue writes no recordings or transcripts. Models and local notes remain on disk in ignored folders. CLI history persistence is disabled and temporary CLI logs are removed on normal child exit. Crashes may leave diagnostics. Codex still manages its own sign-in and local state. Ephemeral mode does not guarantee zero provider retention. Review [OpenAI data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt) and your workspace rules before sharing sensitive text.

DM Sans is bundled under the [SIL Open Font License](public/OFL.txt).
