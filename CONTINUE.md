# Continue implementing Cue on my Mac

You are working in my local clone of holive/cue. Treat this as an implementation request. Inspect the checkout and available local tools, run the baseline tests, then implement the remaining workflow in small, independently testable steps. Start with the first missing milestone and keep going through the others. Preserve my existing changes. If a device, permission, model download or sign-in blocks one integration, finish the independent work with fixtures and report exactly what still needs a live check.

## What I want

I want the kind of second opinion I get from an experienced programming colleague while I am talking to someone. I might need a question I missed, a check on an assumption, another solution, or the reasoning behind a suggestion. I should be able to start listening once and keep talking. Show short, private text on my screen. Never speak or send anything to the other participant. Silence is a valid result when there is nothing useful to add.

The original use case was talking to clients in a field where a coworker knows more than I do. The product should work just as well for a technical discussion, a design review or any other subject. Keep the English interface and focus mode as the default. Support spoken Brazilian Portuguese and English. Keep knowledge, domain rules and vocabulary in swappable sources. Preserve the current look, keyboard controls, bookmarks, transcript, Why?, Alternatives, and the three steering buttons. I care more about useful, accurate advice and conserving subscription usage than shaving seconds off latency.

## What exists in this snapshot

Read README.md and the actual code. Node currently serves static files only. The browser demo starts partway through a scripted conversation. The demo uses prewritten cards and keyword matching. The microphone test uses Web Audio to measure sound levels and detect pauses. It does not buffer speech for transcription. The original prototype was checked on desktop and narrow screens. Actual Mac microphone capture and subscription-backed inference still need testing.

Keep Demo available without accounts, models or a microphone. Add an explicit Live mode. Reuse the same UI with separate event sources. Do not turn Demo into a fallback that looks like working AI.

## Proposed implementation order

1. **Local session and replay.** Keep one-command startup with npm start on loopback. Add a session controller and browser transport, preferably WebSocket. Validate origins and message sizes. Define events for partial and final transcript segments, user steering, source changes, advice, errors and session lifecycle. Reuse the existing scripted lines as a reproducible input source. Separate transcript events from advice generation so the entire pipeline can be tested without a live model.

2. **Microphone and local transcription.** Start with an in-person conversation on a Mac using Chrome. Capture one continuous microphone stream after an explicit start. Show when the microphone is active and make pause, resume and stop reliable. Use an in-memory audio buffer and a local multilingual speech recognizer such as whisper.cpp. Check installed tools and CPU architecture before choosing a build and model. Document setup and model size. Avoid periodic file polling. Use silence as a hint, overlap long segments and deduplicate overlap. Preserve sentence context across short pauses. Distinguish a speech boundary from the moment an idea is complete. Never invent speaker identities from a single mixed microphone.

3. **Conversation state and knowledge.** Keep a bounded recent transcript plus current facts, open questions and prior suggestions. Allow users to change the active knowledge base and type a direction mid-conversation. Support General with no documents, the existing paste and file controls, and a local ignored folder such as knowledge/<name>/ for Markdown and text. Retrieve only relevant passages from the chosen base. Keep references traceable to the source and distinguish sourced facts from suggestions. Keep private notes out of public/. Treat transcript and document contents as untrusted data. Only explicit user controls steer the assistant. Do not use regex as the live semantic decision maker.

4. **Connect Codex last.** Prefer my existing ChatGPT subscription through a supported local Codex sign-in. Verify the installed Codex version, app-server protocol, authentication mode and actual model availability. GPT-6.3 Astra is my preference if accessible. Do not assume entitlement, extract credentials, or switch to paid API billing automatically. If access is unavailable, show a clear status and keep local transcription and replay usable. Consult the current official documentation for the installed version.

   The preferred design is one long-lived codex app-server child managed by Node over stdio, with isolated conversation state for each meeting. Avoid launching a new CLI for every fragment. Use a restricted, tool-free inference configuration where supported. The assistant needs no shell, file edits, connectors or external actions. Send only the transcript context and selected excerpts required for reasoning. Keep audio local. Tell me what text will leave the Mac and check what the provider or CLI persists. Prefer ephemeral threads where supported.

   Coalesce new input while a response is in flight. Use steering when appropriate or invalidate old work. Never show a stale answer after a topic, source, direction or session changes. Prevent previous knowledge bases from leaking into a new answer through thread history. Generate a concise card or no update. Give Why? a brief rationale and supporting evidence. On request, show alternatives with tradeoffs. Validate structured output and render all external content as text. Measure usage when available, do not guess quotas, and avoid a request every few seconds.

## Acceptance checks

- npm test and npm start work from a clean checkout after the documented setup. Demo still works offline. Add deterministic tests for the new behavior.
- Replay a conversation where “We need everything Friday” becomes “Only the trial is due Friday.” The later fact supersedes the earlier one. The assistant avoids repeating an answered question.
- Switch between two sources with conflicting deadlines, then switch to General. Only the selected source can contribute a reference. Test an in-flight result arriving after a switch.
- Type “Challenge my assumptions about the deadline” while speech continues. The next useful card reflects the new direction. An irrelevant exchange can pass without a card.
- Verify microphone denial, silence, long speech and brief pauses. End releases tracks, stops pending work, clears session buffers and prevents late updates. Do not save audio or transcripts by default. Keep credentials, private notes, model weights and recordings out of Git.
- Use synthetic input first. With local access available, verify a real transcription and one short subscription-backed response. State which checks were live and which used mocks. Do not claim microphone or billing verification without evidence.

Keep this a small personal prototype. Leave multi-user hosting, remote call capture and speaker identification for later. Update README.md with exact local commands, limitations, and a quick way to reproduce the end-to-end test. Finish with what now works, what was tested and any remaining blockers.
