// Exercise the real hidden web view with the shipped Ask page, without screen permission.
import AppKit

@main
@MainActor
enum Check {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let origin = URL(string: CommandLine.arguments[1])!
            let ask = AskWindow(origin: origin)
            do {
                try await ask.prepare(capture: true)
                let other = AskWindow(origin: origin)
                do {
                    try await other.prepare(capture: true)
                    fatalError("Expected a mode conflict")
                } catch let failure as Notice {
                    precondition(failure.message.contains("Live"))
                }
                let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
                try await ask.preview(png: png, width: 1, height: 1)
                await ask.abortCapture()
                try await ask.prepare(capture: false)
                precondition(!ask.visible)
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
