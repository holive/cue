# <img src="docs/cue.svg" width="30" height="30" alt="" align="absmiddle"> Cue

**You think out loud. Cue thinks quietly.**

I built Cue for the way I like to brainstorm. I want to finish a thought, glance at a second opinion, and keep talking. Sometimes I’m three ideas further along before I want to come back to the first one.

Cue is a Mac app that listens while you brainstorm, read aloud or talk with someone. Once you start **Live**, Cue can offer a second opinion without waiting for you to ask. It writes short suggestions on your screen so you can keep talking and read them when you’re ready.

[Try the offline demo](#try-it-locally) · [Run the Mac app](#run-the-mac-app) · [Ask about your screen](#ask-about-your-screen)

## Thinking out loud with Live

Imagine you’re using **Solo** to think through a change to your invoicing app.

> **You** — I’m thinking of cutting the free trial from 30 days to 14. Maybe people would decide faster.
>
> **Cue** — How many of today’s paying customers sent their first invoice after day 14?

You keep talking through the rollout, then scroll back to that question when you’re ready to look at the numbers. Cue keeps your place while new suggestions come in. Choose **Latest** to catch up.

In **Conversation**, you can keep your attention on the other person. When someone asks for “everything ready by Friday,” Cue might suggest a question you can use right then.

![Cue’s offline demo in focus mode suggesting “What needs to be ready by Friday?”](docs/cue-focus.png)

### Brief by design

Cue aims to give you one point you can take in at a glance. It can stay quiet when you’ve already worked something out, or drop a suggestion if someone answers the question while Cue is writing it.

You decide when to go deeper. Choose **Why?** to see what prompted a suggestion or **Alternatives** to explore another approach. Bookmark a point to revisit it in **Saved** during the session. Ending Live clears the transcript and bookmarks.

[Explore Live controls](docs/guide.md#session-controls) · [See how Cue decides when to reply](docs/guide.md#when-to-reply) · [Browse scripted replays](evals/README.md)

## Ask about your screen

Sometimes it’s easier to show what you mean. When you’re done brainstorming, choose **End** in Live. You can then send **Ask** two charts from your dashboard and ask, “Do freelancers and small businesses take the same amount of time to send their first invoice?”

1. Choose **Cue → Capture Screen** in the Mac menu bar to capture the whole display.
2. Click two opposite corners inside Cue and choose **Use crop**, or choose **Use full screen**.
3. Click **Send** with the question blank. Once the first screenshot is in the chat, capture the second and send it with your question.

The preview stays on your Mac until you click **Send**. If you crop, Cue sends only the selected area to OpenAI.

Choose **Open Ask** to start with a question or attach an image or text file with the paperclip. You can pin the compact window beside your work and switch conversations with **Chats**. Ask chats are separate from Live. Quitting Cue clears them.

## Run the Mac app

You’ll need macOS 14+, Xcode Command Line Tools, Node 20+, npm and a [supported Codex CLI signed in with ChatGPT](docs/guide.md#codex-setup). Both modes use your ChatGPT subscription for replies. Ask works without Whisper or a microphone.

Run from the repository root. If port 3000 is busy, use `PORT=0 npm run desktop` for the second command.

```sh
npm ci
npm run desktop
```

- **Live** — [Set up Whisper](docs/guide.md#local-speech-on-apple-silicon) on an Apple Silicon Mac, then choose **Open Live** to open Chrome. Choose **Solo** or **Conversation**, then **Start listening with Codex**. Get everyone’s agreement before listening. Audio stays on your Mac. With advice enabled, Cue sends transcript excerpts and [related context](docs/guide.md#privacy-and-limits) to OpenAI.
- **Ask** — Choose **Capture Screen** or **Open Ask**. Ask can run commands without confirmation, with **network access** and a [temporary folder per chat](desktop/README.md#temporary-sandbox) by default. The project stays read-only. Commands can send data to other services, and file contents and output may go to OpenAI. Set [`CUE_ASK_NETWORK=0` or `CUE_ASK_LOCAL=0`](desktop/README.md#local-commands) at launch to disable command networking or all local commands, respectively.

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
