# <img src="docs/cue.svg" width="30" height="30" alt="" align="absmiddle"> Cue

**A second opinion you don’t have to ask for.**

Cue listens as you think out loud or talk with someone. It can flag an assumption, suggest a follow-up question, or stay quiet when you’ve already figured it out. Suggestions appear privately on your screen.

Live suggestions use Whisper on your Mac for transcription and your existing Codex subscription for replies. **No API keys or extra subscriptions required.**

![Cue’s offline demo in focus mode suggesting “What needs to be ready by Friday?” above the steering controls](docs/cue-focus.png)

In focus mode, choose **Why?** to see what prompted a suggestion or **Alternatives** to explore another approach. Exit focus to see the transcript alongside it.

## What Cue caught

In a [scripted replay](evals/README.md), two teams want to cut delays when work changes hands. They plan to check whether people can finish without asking for help.

> **You could say**
>
> I’d also track how long it takes for the next team to act. No one may ask for help, but we could still have the same delay.

## Try it locally

With Node 20+ and npm, run these commands from the repository root.

```sh
npm ci
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) in desktop Chrome and choose **Try demo**. The offline demo uses scripted replies and needs no microphone or account.

For live suggestions, [set up Whisper and Codex](docs/guide.md) on an Apple Silicon Mac. Get everyone’s agreement before listening. Audio stays on your Mac. With advice enabled, Cue sends transcript excerpts and [related context](docs/guide.md#privacy-and-limits) to OpenAI.

Cue is a prototype. Suggestions can arrive after the conversation has moved on.
