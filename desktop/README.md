# Ask Cue desktop preview

This build previews a full display locally. Cropping and sending questions from the window are scheduled for stage 3.

Use macOS 14 or later with Xcode Command Line Tools, Node 20+ and the [existing Cue setup](../docs/guide.md). Run from the repository root. The launcher starts its own server, so stop any previous Cue server on that port first.

```sh
npm ci
npm run desktop
```

1. Click **Cue → Capture Screen** on the display you want. If macOS asks for permission, allow screen recording for the requesting app, quit and relaunch if prompted, then click again. The earlier Cue Test probe has a separate identity.
2. Check the four edges, resolution and absence of the dropdown. Closing the window hides it. **Open Ask** restores it. Cancel a fresh capture to release Ask, or choose **End Ask**.
3. Use **Open Live** to open Chrome. While Live is running or paused, Ask should decline capture. End Live and retry. Starting Live while Ask holds the session should also be blocked.
4. Choose **Quit** to stop the app and its server. The original browser-only command remains `npm start`.

## Checks

- `npm test` runs the portable tests.
- `CUE_TEST_WEBKIT=1 node --test desktop/launch.test.mjs` compiles the app and exercises a hidden native window against a fixture on macOS. It does not capture a screen.
- `sh scripts/check-ask.sh --codex-only` uses two subscription turns with a fixed synthetic image to check the Ask adapter and follow-up context. The desktop preview never supplies pixels to this test.
