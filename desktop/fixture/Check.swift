// Exercise the real hidden web view with the shipped Ask page, without screen permission.
import AppKit
import WebKit

@main
@MainActor
enum Check {
    // Use a private preference domain so checks never move the user's window.
    static func run(origin: URL) async throws {
        let suite = "dev.holive.cue.check.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let ask = AskWindow(origin: origin, defaults: defaults)
        precondition(ask.pinButton.state == .on && ask.window.level == .floating)
        precondition(!ask.window.hidesOnDeactivate && ask.window.collectionBehavior.contains(.canJoinAllSpaces))
        precondition(ask.compactButton.state == .off)
        precondition(ask.pinButton.image != nil && ask.compactButton.image != nil)
        let regular = ask.window.frame
        ask.pinButton.performClick(nil)
        precondition(ask.pinButton.state == .off && ask.window.level == .normal)
        ask.compactButton.performClick(nil)
        precondition(ask.compactButton.state == .on && ask.window.frame.width == 420)
        ask.window.setContentSize(NSSize(width: 420, height: 400))
        let compact = ask.window.frame
        ask.compactButton.performClick(nil)
        precondition(ask.window.frame == regular)
        ask.compactButton.performClick(nil)
        precondition(ask.window.frame == compact)
        try await ask.prepare(capture: true)

        let other = AskWindow(origin: origin, defaults: defaults)
        precondition(other.window.level == .normal && other.compactButton.state == .on)
        precondition(other.window.frame == compact)
        do {
            try await other.prepare(capture: true)
            fatalError("Expected a mode conflict")
        } catch let failure as Notice {
            precondition(failure.message.contains("Live"))
        }
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
        let controlsVisible = try await ask.preview(png: png, width: 1, height: 1)
        precondition(controlsVisible, "Crop actions must fit in the compact window")
        ask.compactButton.performClick(nil)
        precondition(ask.window.frame == regular && ask.compactButton.image != nil)
        ask.pinButton.performClick(nil)
        precondition(ask.window.level == .floating)
        await ask.abortCapture()
        try await ask.prepare(capture: false)
        precondition(!ask.visible && !other.visible)
        guard let web = ask.window.contentView as? WKWebView, web.uiDelegate === ask else {
            throw Notice("Missing Ask file picker delegate")
        }
        // Test actual WebKit File and canvas APIs without opening a chooser
        // or reading a file from the user's Mac.
        let passed: Bool = try await withDeadline {
            let result = try await web.callAsyncJavaScript("""
                const el = id => document.getElementById(id);
                const pause = () => new Promise(resolve => setTimeout(resolve, 25));
                while (el('reset').disabled) await pause();
                const file = new File(['First note'], 'notes.txt', {type:'text/plain'});
                const data = new DataTransfer();
                data.items.add(file);
                el('file').files = data.files;
                await el('file').onchange();
                if (el('attachment').hidden || el('send').disabled) return false;
                el('reset').click();
                if (!el('attachment').hidden || !el('send').disabled) return false;
                el('chats').click();
                document.querySelector('[data-chat="main"]').click();
                if (!el('attachment').textContent.includes('First note')) return false;
                const bytes = Uint8Array.from(atob(sample), c => c.charCodeAt(0));
                const image = await window.readCueFile(new File([bytes], 'sample.png', {type:'image/png'}));
                return image.width === 1 && image.height === 1 && image.url.startsWith('data:image/png');
                """, arguments: ["sample": png.base64EncodedString()], in: nil, contentWorld: .page)
            return result as? Bool == true
        }
        precondition(passed, "Switching chats must preserve the attachment and allow image uploads")
    }

    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let origin = URL(string: CommandLine.arguments[1])!
            do {
                try await run(origin: origin)
                exit(EXIT_SUCCESS)
            } catch {
                let detail = (error as? Notice)?.message ?? error.localizedDescription
                fputs("Ask bridge test failed: \(detail)\n", stderr)
                exit(EXIT_FAILURE)
            }
        }
        app.run()
    }
}
