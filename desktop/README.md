# Ask Cue desktop preview

Capture a display from the menu bar and ask Codex about it. The default model is Sol 6.2 High when available. Use Open Ask to ask a text-only question.

Use macOS 14 or later with Xcode Command Line Tools, Node 20+ and the [existing Cue setup](../docs/guide.md). Run from the repository root. The launcher starts its own server. If port 3000 is busy, use `PORT=0 npm run desktop` to choose a free port. Ask and Live share a mode lock only when running on the same server.

```sh
npm ci
npm run desktop
```

1. Click **Cue → Capture Screen** on the display you want. If macOS asks for permission, allow screen recording for the requesting app, quit and relaunch if prompted, then click again. The earlier Cue Test probe has a separate identity.
2. Click two opposite corners on the frozen preview, then choose **Use crop**. Alternatively choose **Use full screen**. Cancel keeps an existing draft. The thumbnail shows the image that will go to Codex with your question.
3. Type a question and click **Send**. Enter sends and Shift-Enter adds a line. Send transmits the question and approved image to OpenAI through Codex. Additional screenshots join the same thread. Text follow-ups use existing context. Stopping a reply cannot retract an already submitted image.
4. Closing the window hides it. **Open Ask** restores it. **New chat** clears the current conversation. **End Ask** also releases the mode. The window keeps thumbnails in the chat history. Codex can still refer to the full approved images in the current thread. If the connection drops, reopen Ask to recover the pending draft in a new conversation. It won’t be sent automatically.
5. Use **Open Live** to open Chrome. While Live is running or paused, Ask should decline capture. End Live and retry. Starting Live while Ask holds the session should also be blocked.
6. Choose **Quit** to stop the app and its server. The original browser-only command remains `npm start`.

## Checks

- `npm test` runs the portable tests.
- `CUE_TEST_WEBKIT=1 node --test desktop/launch.test.mjs` compiles the app and exercises the real Ask page in a hidden native window with a synthetic PNG on macOS. It does not capture a screen.
- `sh scripts/check-ask.sh --codex-only` uses two subscription turns with a fixed synthetic image to check the Ask adapter and follow-up context. This check does not use your screen.
- With Playwright and Chromium available, run `node evals/ask/browser.mjs` for the local browser regression test. Set `CUE_BROWSER=webkit` to run it with Playwright WebKit. Both use a generated display and simulated replies.
