# <img src="docs/cue.svg" width="30" height="30" alt="" align="absmiddle"> Cue

**A second opinion on what you see and what you say.**

Cue lives in your Mac’s menu bar. In **Ask**, you show Cue a screenshot or file and ask a question. In **Live**, Cue listens as you talk and suggests questions you might have missed.

[Run the Mac app](#run-the-mac-app) · [Try the offline Live demo](#try-it-locally)

## Ask about your screen

Imagine sending Cue screenshots of two weekly reports, one before your team introduced a checklist and one after.

> **You** — Did the checklist speed up handoffs between teams?
>
> **Cue** — Fewer people needed help. The share who finished on their own rose from 82% to 94%. But the median wait for the next team to start stayed at six hours, so I wouldn’t claim faster handoffs.

1. Choose **Cue → Capture Screen** to capture the whole display.
2. Click two opposite corners inside Cue and choose **Use crop**, or choose **Use full screen**.
3. Click **Send** with the question blank. Once the first screenshot is in the chat, capture the second and send it with your question.

The preview stays on your Mac until you click **Send**. If you crop, Cue sends only the selected area to OpenAI.

You can also choose **Open Ask** to type a question or attach an image or text file with the paperclip. Keep the compact window pinned beside your work and switch conversations with **Chats**. Quitting Cue clears the chat history.

## Live suggestions as you talk

Live can catch the same issue while you’re still deciding what to measure. In a [scripted replay](evals/README.md), two teams want faster handoffs. They plan to track whether people can finish without asking for help. Cue offers a suggestion without waiting for a question.

> **You could say**
>
> I’d also track how long it takes for the next team to act. No one may ask for help, but we could still have the same delay.

Live listens while you think out loud or talk with someone. It can suggest a follow-up, flag an assumption or stay quiet. Suggestions appear privately on your screen.

![Cue’s offline Live demo in focus mode suggesting “What needs to be ready by Friday?” above the steering controls](docs/cue-focus.png)

Choose **Why?** to see what prompted a suggestion or **Alternatives** to explore another approach. Exit focus mode to see the transcript alongside it.

## Run the Mac app

You’ll need macOS 14+, Xcode Command Line Tools, Node 20+, npm and a [supported Codex CLI signed in with ChatGPT](docs/guide.md#codex-setup). Both modes use your ChatGPT subscription for replies. Ask works without Whisper or a microphone.

Run from the repository root. If port 3000 is busy, use `PORT=0 npm run desktop` for the second command.

```sh
npm ci
npm run desktop
```

- **Ask** — Choose **Capture Screen** or **Open Ask** in the Cue menu. By default, Ask can run [local commands](desktop/README.md#local-commands) without confirmation in a read-only sandbox. Project file contents and command output may go to OpenAI. To disable commands, launch with `CUE_ASK_LOCAL=0 npm run desktop`.
- **Live** — [Set up Whisper](docs/guide.md#local-speech-on-apple-silicon) on an Apple Silicon Mac, then choose **Open Live** to open Chrome. Get everyone’s agreement before listening. Audio stays on your Mac. With advice enabled, Cue sends transcript excerpts and [related context](docs/guide.md#privacy-and-limits) to OpenAI.

Use one mode at a time. **End Ask** keeps your chats available while you use Live. In Live, choose **End** to switch back. Pausing still holds the session.

[Desktop guide](desktop/README.md) · [Live setup and controls](docs/guide.md)

## Try it locally

To explore Live without a microphone or account, use Node 20+ and npm from the repository root.

```sh
npm ci
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) in desktop Chrome and choose **Try demo**. The offline demo uses scripted replies.

Cue is a prototype. Check important claims, and keep in mind that live suggestions can arrive after the conversation has moved on.
