# Meeting audio validation

**Keep tab audio opt-in and use headphones.** Verify on the supported Mac before relying on remote coverage. Live Conversation starts with one microphone. The user can add the audio from a single Chrome meeting tab after confirming agreement. This limits the scope compared with a system-wide loopback input. It excludes native app calls. A virtual mixer would require separate installation and careful routing to preserve the two inputs. See the [operator guide](../../docs/guide.md#meeting-tab-audio).

## What was exercised

| Environment on 25 December 2026 | Evidence | Unverified |
| --- | --- | --- |
| Apple Silicon Mac, desktop Chrome, headphones | No device available | Mic isolation, picker and tab playback, ASR, permission indicators |
| Apple Silicon Mac, desktop Chrome, speakers | No device available | Leakage, browser echo cancellation, overlap and duplicate rate |
| Linux, Chromium 141.0.7390.0, Playwright | Generated MediaStreams, audio worklet, loopback WebSocket, VAD, marker decoder and UI | Headless native picker returned unsupported. Both media requests were simulated. No physical mic, screen or meeting captured |
| Linux x86-64, Node 24.24, CPU, whisper.cpp 1.8.2 | Six generated voices through the local resident worker using the installer-verified Medium Q5_0 weights | Mac/Metal performance and natural voices |
| Signed-in Codex with synthetic finalized text | Live monitor, writers, validation and on-demand details | Actual meetings, impact on decisions and end-to-end visible advice latency |

### Capture and duplicates

At Step 7 (`e937f2a`) the browser requested a single mono mic. One generated local tone reached the recognizer. A separate tab tone did not (0/1). Adding a delayed, attenuated copy of the remote tone to the mic input made it audible (1/1), without source information. This models isolation and leakage. It cannot establish how much sound a particular headset or room transmits.

The [PCM replay](replay.mjs) uses [six fixed sentences](lines.json) and two or three distinct Piper voices per meeting. It injects 100 ms frames into Session without sleeps. A fake recognizer matches an exact interior waveform against its isolated clip and returns the [frozen local transcription](asr.jsonl). Each row runs one two-person and one three-person case in each language. A third voice appears on the tab and leaves before the local question. No participant roster is available.

| Simulation | Remote clips received on tab | Local clips received on mic | Extra copies | Wrong channels |
| --- | ---: | ---: | ---: | ---: |
| Mic only, isolated remote audio | 0/6 | 4/4 | 0 | 0 |
| Separate inputs | 6/6 | 4/4 | 0 | 0 |
| Separate inputs with a 137 ms delayed mic copy at 24% amplitude | 6/6 | 4/4 | 0 | 0 |
| Local speech overlapping a remote voice | 6/6 | 4/4 | 0 | 0 |

All six injected echoes were skipped. The detector compares 20 ms waveform windows with a short delay search on up to 16 seconds of recent tab PCM in memory. It never compares words across sources. Limited clock drift and brief mismatches are allowed. Real acoustic reflections, attenuation and processing can leave duplicates. A quiet utterance under a strong echo can be lost. One development browser run under concurrent Whisper load let a duplicate through despite three prior passes. We adjusted the drift tolerance and kept the duplicate assertion. Physical performance is unknown.

The [browser check](browser.mjs) uses generated sweeps, a blank video track and a marker decoder. It checks agreement before opening the picker, absent audio, rejected windows, late grants, tab silence, dropout and reattachment, simultaneous input, source labels, persistent mute, mic loss, restart and release on pause and end. The [offline tests](../../test/capture.test.mjs) also cover denied and unsupported sharing, late grants after End, canceled decodes, repeated words, rolling prompt windows and the original detail context.

Three final runs of the browser test passed. Times below start when the generated sweep ends and stop when the server calls the marker decoder. Browser automation and the 100 ms frame boundary contribute jitter. The paired median change was −44 ms. This sample is too small to establish a speedup or isolate overhead.

| Sweep end to marker decoder, ms | Run 1 | Run 2 | Run 3 | Median | p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mic before adding tab | 1,097 | 1,097 | 1,100 | 1,097 | 1,100 |
| Mic with tab | 1,116 | 1,050 | 1,056 | 1,056 | 1,116 |
| Tab with mic | 1,031 | 1,052 | 1,030 | 1,031 | 1,052 |

### Local transcription and timing

[Real-time paced injection](dual.jsonl) used one three-speaker meeting per language. It sent each of two remote voices separately through the same tab input, then one local mic question. The real decoder returned 4/4 remote segments and 2/2 local segments with correct channel labels, zero duplicates and **one material word error**. The English invoice promise changed from “I will send” to “It will send.” The Portuguese line “A Joana vai medir o vão amanhã. Eu falo com a fábrica hoje.” survived with a capitalization change. A channel match alone cannot establish who made a promise.

The six clip-end to final times were 21.334, 35.883 and 49.866 seconds in Portuguese and 18.941, 34.098 and 48.599 seconds in English. Median 34.991 s and nearest-rank p95 49.866 s. This measures from the last 100 ms frame of the synthetic file, including any trailing quiet. CPU decoding fell badly behind. These timings exclude browser capture, Codex and rendering. The same serial queue serves both inputs to avoid loading a second model. When both are busy, the second can wait a whole decode. The age limit is a two-minute combined PCM budget. Per-source VAD, overlap and repeated-word history stay separate. The matcher adds processing but no hold timer. There is no paired real-device estimate of added latency.

### Diarization decision

Source separation answers which input supplied a clip. Diarization would estimate which anonymous voice spoke when, even within one input. Neither operation provides a person's name. We checked the feasibility of relying on the transcript by [mixing the two remote voices](mixed.jsonl) at equal gains with the same onset. Both mixtures failed. Portuguese lost Joana’s measurement. English produced “Maria will sign the contracts tomorrow and will call the carrier today”, wrongly moving the call to Maria and omitting the invoice. **Do not use mixed speech as an ownership record.**

We did not benchmark a speaker-clustering model or claim a diarization error rate. Whisper returns one text string per clip. Turn order, channel names and repeated pronouns are insufficient to link voices. Keep identities open. Before adding a local diarizer, compare it against annotated speaker intervals including joins, exits and overlaps. Measure missed speech, false alarms, speaker confusion, owner transfers and the added delay on the supported Mac. Require independent confirmation before mapping an anonymous cluster to a person.

### Ownership checks

[Four automatic checks](ownership.jsonl) used exact synthetic scripts, separately from ASR. Both two-person follow-ups repeated information already supplied and the monitor waited. Both three-person questions about two anonymous promises produced cards. Neither merged the speakers, assigned the user a task or transferred a named owner's action. Both details asked for confirmation. [Two Reply now probes](reply.jsonl) used the isolated Whisper outputs. Each kept the named owner and the unidentified caller distinct. The English result omitted the damaged invoice promise from facts. Zero transfers in four displayed answers cannot establish a general error rate. The ten reported calls used 15,400 tokens. No real meeting data was used.

## Reproduction

From the repository root after npm setup, run `npm test`. Install Playwright and its matching Chromium separately for the browser probe. Set `CHROMIUM` for an alternate executable and `NODE_PATH` for an external Playwright installation.

```sh
node evals/capture/browser.mjs
node evals/capture/ownership.mjs
```

For the speech tests install Python 3.12, piper-tts 1.3.0 and ffmpeg. Place the six Piper voice models named in [lines.json](lines.json) and their matching .onnx.json files in a separate directory. Supply its path below. Generated audio stays under ignored .local/capture. Follow the [Whisper setup](../../docs/guide.md#local-speech-on-apple-silicon) before the last three commands. Set CUE_CPU=1 for CPU. Leave it unset to measure Metal. Models and synthesis can vary by environment.

```sh
python3 evals/capture/speech.py /path/to/piper-voices
node evals/capture/replay.mjs
node evals/capture/recognize.mjs
node evals/capture/recognize.mjs --mix
node evals/capture/dual.mjs
```

Only the following optional checks use the signed-in subscription. They send fixed synthetic text. The second reads the checked-in isolated ASR results. Leave CUE_DECISION_CHECKS and CUE_ANTICIPATE unset. Reproduce the frozen Step 7 benchmark at its [pinned revision](https://github.com/holive/cue/commit/e937f2a37906192a8a5f857f65c7c10c3c45b025) because its source hashes include session.mjs.

```sh
node evals/capture/ownership.mjs --live
node evals/capture/ownership.mjs --live --reply
```

## Mac verification still required

1. Record Mac model, macOS and Chrome versions, audio route, Whisper model and CPU/Metal setting. Start a synthetic test call in its own Chrome tab. Use the generated WAVs for remote voices and a separate source near the mic for the local question. Obtain agreement before listening. Use Transcript only. Keep recordings and private transcripts out of logs.
2. Repeat the same two- and three-voice scripts in English and Portuguese, first through headphones and then speakers. With mic only, count which remote lines actually appear. Add tab audio and repeat. Verify playback continues, the video track is released, tab audio survives and no other tab or app is heard. For real calls, pause before anyone joins and confirm agreement.
3. Include two voices on the tab talking together, independent simultaneous mic speech, echoes and the same words spoken twice by different people. Check names, actions and times independently of channel labels. Compare duplicates, missed phrases and wrong owners. Record the time from each speech end to final text and pair identical runs with and without tab sharing. Check queue warnings and the time until any useful insight is visible separately.
4. Deny or cancel the picker, select a window, omit audio, mute, unplug and switch inputs, close and reopen the tab. Verify clear status, mic fallback and no automatic sharing. If tab audio fails after video stops, use mic only. Keep the tab feature experimental until this passes.
5. Pause and end during speech and while requests are pending. Check Chrome and macOS indicators, absence of late text, and that Resume starts mic only. Repeat with inactivity, page close and local server shutdown.
