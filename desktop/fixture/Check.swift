// Exercise the real hidden web view against a local fixture, without screen permission.
import AppKit

@main
@MainActor
enum Check {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            let ask = AskWindow(origin: URL(string: CommandLine.arguments[1])!)
            do {
                do {
                    try await ask.prepare(capture: true)
                    fatalError("Expected a Live conflict")
                } catch let failure as Notice {
                    precondition(failure.message.contains("Live"))
                }
                try await ask.prepare(capture: true)
                try await ask.preview(png: Data([0, 255]), width: 3360, height: 2100)
                await ask.abortCapture()
                try await ask.prepare(capture: false)
                precondition(!ask.visible)
                exit(EXIT_SUCCESS)
            } catch {
                fputs("Ask bridge test failed.\n", stderr)
                exit(EXIT_FAILURE)
            }
        }
        app.run()
    }
}
