// Exercise the real hidden web view with the shipped Ask page, without screen permission.
import AppKit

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
