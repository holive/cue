# Cue

**A second opinion you don’t have to ask for.**

Cue listens while you think out loud or talk with someone. It quietly shows a suggestion on your screen when it spots something you might have missed. If you work it out first, Cue can [skip the reply](docs/guide.md#when-to-reply).

## What that looks like

Here’s how a scripted conversation starts in Cue’s demo.

> **Alex** We keep losing time between teams. I’d like to try a different approach.

Later, you’re deciding how to judge a trial with one team.

> **You** What would tell you the trial worked?
>
> **Alex** If they can finish without asking for help. I can collect that feedback.

In one replay, Cue picked up on something neither of you had mentioned since the start.

> **Measure wait time as well as requests for help**
>
> The team can finish without help and still lose time between teams. Record the time from transfer to the next action. Compare it with a similar transfer under the current process. If no comparison is available, report the wait without claiming it decreased.

We ran the [same conversation seven times](evals/README.md). In [an earlier run](evals/README.md#what-changed), Cue lost track of the delay when the conversation turned to approvals.

## When to use it

**Solo** is for thinking out loud. Walk through a bug, read a log entry and rule out your first guess. You can say “Wait, let me finish” or ask Cue to explain its second suggestion.

**Conversation** is for talking with other people. Cue suggests wording you can use. Everyone’s voice comes through the same microphone, so you steer Cue with the on-screen controls.

In either mode, you can bring your own [project notes](docs/guide.md#project-notes). Open **Why?** to see the transcript excerpt behind a reply, or **Alternatives** for two other approaches and their tradeoffs. Cue supports English and Brazilian Portuguese. The interface is in English.

## Try it locally

Use Node 20+ (tested on 26.7), npm and desktop Chrome. Run these commands from the repository root.

```sh
npm ci
npm test
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) and choose **Try demo**. The demo works offline after setup and uses prewritten suggestions. You don’t need a microphone or an account.

To generate fresh replies to the same conversation, [set up Codex](docs/guide.md#codex-setup) with your ChatGPT account. Choose **Replay options → Input → Replay demo lines → Start with Codex**. For live speech, [install Whisper on Apple Silicon](docs/guide.md#local-speech-on-apple-silicon).

## Before you turn on the microphone

Cue is a prototype. Replies can arrive after the conversation has moved on. In the [Phase 2.3 replay](evals/README.md#replay-results), displayed replies took 18.8 seconds on average from the first model call. That excludes transcription and scheduling.

Cue transcribes audio on your Mac. It never speaks, captures your screen or controls other apps. **Transcript only** keeps processing local. With advice enabled, Cue sends recent text, conversation memory, steering instructions, matching notes and drafts to OpenAI through your ChatGPT sign-in. Check that everyone agrees before using it in a conversation.

[Setup and controls](docs/guide.md) · [How Cue decides when to reply](docs/guide.md#when-to-reply) · [Privacy and limits](docs/guide.md#privacy-and-limits) · [Evaluation history](evals/README.md)

DM Sans is bundled under the [SIL Open Font License](public/OFL.txt).
