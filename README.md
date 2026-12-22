# Cue

Cue is a quiet second opinion during a conversation. A single card suggests a question, challenges an assumption or offers another way forward. Open **Why?** for context or **Alternatives** to compare options.

## Run the prototype

Use Node.js 20 or newer. No dependencies or API keys are needed for this demo.

```sh
npm test
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in Chrome. Use `PORT=3100 npm start` if the default port is busy.

1. Start in focus mode. Select **Check assumptions** or **Explore options** to change the card.
2. Open **General**, choose **Project notes** and enter “Check Friday risks”. The reference under the card comes from the selected notes.
3. Choose **Exit focus** to see the transcript, advance a line, or revisit saved cards.
4. **Test microphone** measures volume and pauses on this device. It runs separately from the scripted demo.

The dialogue and suggestions are prewritten. Steering uses keyword matches. Pasted notes, Markdown files and bookmarks last until reload. The static server only serves the interface. It has no transcription or Codex connection.

## Continue in Codex

From this repository in a terminal with Codex installed, run

```sh
codex "$(cat CONTINUE.md)"
```

[CONTINUE.md](CONTINUE.md) is the complete implementation prompt. It includes the product decisions, proposed local architecture, milestones and acceptance tests. You can also paste it into a local Codex session.

## Files

- `public/index.html` and `public/style.css` define the interface.
- `public/app.js` implements the demo controls, notes, bookmarks and mic test.
- `public/data.js` contains the scripted conversation and example knowledge bases.
- `server.mjs` serves the static demo on loopback. `test/demo.test.mjs` checks the assets and route boundaries.

DM Sans is bundled under the [SIL Open Font License](public/OFL.txt).
