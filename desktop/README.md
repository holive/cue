# Cue for macOS

Choose **Open Ask** to start a chat with text, an image or a text file. **Capture Screen** brings a screenshot into Ask for you to crop and review. **Open Live** opens the [conversation assistant](../docs/guide.md) in Chrome.

Use macOS 14 or later with Xcode Command Line Tools, Node 20+ and npm. For Ask, [sign in to Codex with ChatGPT](../docs/guide.md#codex-setup). Ask defaults to Sol 6.2 High when available. Only live audio needs [Whisper](../docs/guide.md#local-speech-on-apple-silicon).

Run from the repository root. The launcher starts its own server. If port 3000 is busy, use `PORT=0 npm run desktop` to choose a free port. Ask and Live share a mode lock only when running on the same server.

```sh
npm ci
npm run desktop
```

1. Click **Cue → Capture Screen** on the display you want. If macOS asks for permission, allow screen recording for the requesting app, quit and relaunch if prompted, then click again. The earlier Cue Test probe has a separate identity.
2. Click two opposite corners on the frozen preview, then choose **Use crop**. Alternatively choose **Use full screen**. Cancel keeps an existing draft. The thumbnail shows the image that will go to Codex with your question.
3. To share several screenshots, click **Send** with the text field empty after each capture. Wait for **Screenshot added to this chat** before capturing the next one. Each send uses one Codex turn. Ask your question in the same chat, with or without a final screenshot. Enter sends and Shift-Enter adds a line. Send transmits the question, approved image or both to OpenAI through Codex. Additional screenshots join the same thread. Text follow-ups use existing context. Stopping a reply cannot retract an already submitted image.
4. Closing the window hides it. **Open Ask** restores it. **New chat** starts a separate conversation. **Chats** lets you switch back. **End Ask** releases the mode for Live and keeps your chats in memory.
5. Use **Open Live** to open Chrome. While Live is running or paused, Ask should decline capture. End Live and retry. Starting Live while Ask holds the session should also be blocked.
6. Choose **Quit** to stop the app and its server and clear the chats. The original browser-only command remains `npm start`.

## Conversations

Each chat keeps its own Codex context, visible messages, model selection, draft and pending attachment. The first message or file names the chat. Open **Chats** to choose a conversation. To delete one, click its **×** and then **Delete?**. Cue keeps up to 12 Codex sessions open and asks you to delete one when full. It never silently replaces an older conversation.

You can switch chats and draft a question while a reply streams. Click **Return to chat** to see the reply or stop it. Only one reply runs at a time. Wait for it to finish or stop it before sending elsewhere or choosing **End Ask**.

Cue keeps this history in the running app and does not write a chat archive to disk. Quitting or reloading the web view clears it. If the connection drops, reopen Ask. Previous messages can still be read in the same window, but offline chats have lost their Codex context. **New chat** lets you recover an offline draft without sending it automatically.

## Attach a file

Click the paperclip beside the model selector. Pick one file, check the preview and click **Send**. You can add a question or leave it blank and ask later. A successful selection replaces the pending attachment. Use **×** to remove it. To compare several files, send them one at a time in the same chat.

- **Images** support PNG, JPEG and WebP up to 32 megapixels. The source and converted PNG must each fit in 20 MiB. Ask sends the converted image and keeps a thumbnail in the chat.
- **Text** supports UTF-8 files up to 256 KiB, including TXT, Markdown, CSV, logs, JSON and common source files. This limit is separate from the 16,000-character question. Ask sends the filename and text, without the local path.

Only attach material you want sent to Codex. Selecting a file does not give Ask access to its containing folder. Local commands still use the project shown above the composer.

## Long replies

After three minutes without new text or a command update, Ask shows a waiting message. It keeps the same turn running with the existing chat and screenshots. It never resends the question automatically.

**Stop** requests cancellation of the current reply. Once it stops, Ask keeps any partial text visible and restores the question and attachment for editing. You can continue in the same chat. A process crash, a disconnected session or quitting Cue can still end the temporary thread.

## Floating Ask window

Use the two buttons on the right of the macOS title bar.

- **Pin** starts on. Ask stays above ordinary windows when you switch apps or desktops. Click the pin again for normal window behavior. Opening Ask or a new capture brings it forward. Incoming replies let you keep typing in another app.
- **Compact window** opens a narrow chat near the right edge of the display. Click the arrows again to restore the regular window. Switch sizes during a reply or between the two crop clicks without restarting the chat.

Cue saves the pin setting, the last layout and each layout's size and position on this Mac. Quitting still ends the conversation. Capture Screen hides Ask and excludes Cue's own windows from the screenshot.

To check the floating window, send a question, then switch to another app and type while the reply streams. Try a capture with Ask pinned. Confirm the preview omits the window. Move and resize the compact window, quit Cue, relaunch and choose **Open Ask** to check the saved layout.

## Local commands

Ask runs commands on your Mac **without a confirmation prompt**. By default, each chat has a writable temporary folder and network access. The selected project (the Cue checkout by default) stays read-only. The composer shows the folder and whether command networking is on. Live and replays have no shell.

Use a trusted project. Networked commands can send data to other services and may reach local or private addresses. Cue instructs the model to use public destinations and keep project data private, but these instructions do not enforce a network boundary. File excerpts and command output may also go to OpenAI as model context. Avoid projects containing secrets.

Choose settings at launch. Combine the variables as needed.

```sh
CUE_ASK_PROJECT="$HOME/projects/my-app" npm run desktop
CUE_ASK_NETWORK=0 npm run desktop
CUE_ASK_SCRATCH=0 npm run desktop
CUE_ASK_LOCAL=0 npm run desktop
```

- `CUE_ASK_NETWORK=0` disables command networking while keeping temporary writes. Codex still connects to OpenAI.
- `CUE_ASK_SCRATCH=0` disables temporary writes independently of the network setting. Set both variables to `0` for read-only commands without networking.
- `CUE_ASK_LOCAL=0` disables the entire command tool, including networking and temporary writes.

Ask uses shell commands for HTTP requests. This does not enable a separate search engine. Network availability depends on your Mac and any Codex policies. Commands run for up to 90 seconds. Install project dependencies separately.

### Temporary sandbox

Quit Cue and run these commands from the checkout. The check uses a disposable project and a supported Codex CLI signed in with ChatGPT. It runs a script across two commands, verifies that writes to the project and its parent fail, requests only HTTPS headers from `https://example.com/`, and checks cleanup. No model turn is used.

```sh
sh scripts/check-ask.sh --network &&
PORT=0 npm run desktop
```

Look for **Temp sandbox · Network on** above the composer. Try “Write a Node script in your temporary folder to fetch https://example.com/ and report the HTTP status. Run it and keep the script for my next question.”

- Commands start in the read-only project. Each chat gets its own writable folder, available as `$CUE_SCRATCH` and `$TMPDIR`. For tests that write relative paths, copy the necessary files into that folder and run the tests there.
- Switching chats, hiding the window or choosing **End Ask** keeps the folder. Deleting the chat, losing its worker or quitting Cue triggers cleanup. A crash can leave files behind. Save any results you need before deleting the chat.
- The Codex profile also requests read access to the Node installation, platform defaults and, on macOS, `/System/Library/OpenSSL/openssl.cnf` for Node startup. There are no separate CPU, memory or disk quotas.

## Checks

- `sh scripts/check-ask.sh --scratch` checks temporary execution and cleanup with command networking off.
- `sh scripts/check-ask.sh --local` checks Node and runs a temporary test with a read-only, network-disabled command profile. If `node --test` fails, it also tries the file directly and reports the original failure. If either works, one subscription turn checks that Ask runs it again and returns the new random value. Failed probes show a bounded excerpt of the command output.

- `npm test` runs the portable tests.
- `CUE_TEST_WEBKIT=1 node --test desktop/launch.test.mjs` compiles the app and checks pinning, both layouts, saved preferences, crop controls, chat switching and synthetic file attachments in a hidden native window on macOS. Manually check the native file chooser with the paperclip.
- `sh scripts/check-ask.sh --codex-only` uses two subscription turns with a fixed synthetic image to check the Ask adapter and follow-up context. This check does not use your screen.
- With Playwright and Chromium available, run `node evals/ask/browser.mjs` for the local browser regression test. Set `CUE_BROWSER=webkit` to run it with Playwright WebKit. Both use a generated display and simulated replies.
