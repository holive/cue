import AppKit
import ScreenCaptureKit

@main
@MainActor
final class Cue: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let origin: URL
    private let ask: AskWindow
    private var busy = false

    static func main() {
        let args = CommandLine.arguments
        guard args.count == 2, let origin = URL(string: args[1]), let port = origin.port,
              (1...65535).contains(port), args[1] == "http://127.0.0.1:\(port)"
        else { exit(EXIT_FAILURE) }

        // EOF must also stop Cue if Node is killed during a permission prompt.
        DispatchQueue.global().async {
            _ = FileHandle.standardInput.readDataToEndOfFile()
            exit(EXIT_SUCCESS)
        }
        let app = NSApplication.shared
        let delegate = Cue(origin: origin)
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }

    private init(origin: URL) {
        self.origin = origin
        self.ask = AskWindow(origin: origin)
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let diagnostic = ProcessInfo.processInfo.environment["CUE_DIAGNOSTICS"] == "1"
        item.button?.title = diagnostic ? "Cue 3" : "Cue"
        if diagnostic { print("Cue 3 · \(origin.absoluteString) · PID \(ProcessInfo.processInfo.processIdentifier)") }
        let menu = NSMenu()
        menu.addItem(withTitle: "Capture Screen", action: #selector(capture), keyEquivalent: "").target = self
        menu.addItem(withTitle: "Open Ask", action: #selector(openAsk), keyEquivalent: "").target = self
        menu.addItem(withTitle: "Open Live", action: #selector(openLive), keyEquivalent: "").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "").target = NSApp
        item.menu = menu
        print("Cue is in the menu bar. Choose Open Ask, Capture Screen or Open Live. Quit stops the server.")

        // An accessory app has no default Edit menu for the web view's composer.
        let main = NSMenu()
        let edit = NSMenu(title: "Edit")
        for (title, action, key) in [("Undo", "undo:", "z"), ("Redo", "redo:", "Z"),
                                     ("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
                                     ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        main.addItem(NSMenuItem())
        main.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit
        NSApp.mainMenu = main
    }

    @objc private func openLive() {
        performAction {
            guard let chrome = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.google.Chrome")
            else { throw Notice("Open \(self.origin.absoluteString) in desktop Chrome to use Live.") }
            _ = try await NSWorkspace.shared.open([self.origin], withApplicationAt: chrome,
                                                  configuration: NSWorkspace.OpenConfiguration())
        }
    }

    @objc private func openAsk() {
        performAction {
            try await self.ask.prepare(capture: false)
            self.ask.reveal()
        }
    }

    @objc private func capture() {
        let cursor = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { $0.frame.contains(cursor) }
        performAction { [self] in
            guard let screen,
                  let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
            else { throw Notice("Couldn’t identify the display. Try again.") }
            try await ask.prepare(capture: true)
            let restore = ask.visible
            ask.hide()
            do {
                guard CGPreflightScreenCaptureAccess() else {
                    let granted = CGRequestScreenCaptureAccess()
                    throw Notice(granted ? "Click Capture Screen again." :
                        "Allow screen recording in System Settings → Privacy & Security. Quit Cue and rerun npm run desktop, then click Capture Screen again.")
                }
                try await capturePreview(screen, id: id.uint32Value)
            } catch {
                await ask.abortCapture()
                if restore { ask.reveal() }
                throw error
            }
            ask.reveal()
        }
    }

    private func capturePreview(_ screen: NSScreen, id: CGDirectDisplayID) async throws {
        // Wait for the dropdown and Ask to leave the compositor before taking one frame.
        try await Task.sleep(nanoseconds: 300_000_000)
        let image = try await withDeadline {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            try Task.checkCancellation()
            guard let display = content.displays.first(where: { $0.displayID == id })
            else { throw Notice("Display disconnected. Try again.") }
            // Also exclude Cue at capture time if a floating window is still
            // in the compositor after orderOut (e.g. during a Space change).
            let pid = ProcessInfo.processInfo.processIdentifier
            let ownWindows = content.windows.filter { $0.owningApplication?.processID == pid }
            let filter = SCContentFilter(display: display, excludingWindows: ownWindows)
            let config = SCStreamConfiguration()
            config.width = Int((screen.frame.width * screen.backingScaleFactor).rounded())
            config.height = Int((screen.frame.height * screen.backingScaleFactor).rounded())
            config.showsCursor = false
            return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
        }
        guard let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])
        else { throw Notice("Couldn’t encode the screen capture.") }
        try await ask.preview(png: png, width: image.width, height: image.height)
    }

    private func performAction(_ action: @escaping @MainActor () async throws -> Void) {
        guard !busy else { NSSound.beep(); return }
        busy = true
        Task { @MainActor in
            defer { busy = false }
            do { try await action() }
            catch {
                let alert = NSAlert()
                alert.messageText = "Cue"
                alert.informativeText = (error as? Notice)?.message ?? "Couldn’t complete this action. Try again."
                NSApp.activate(ignoringOtherApps: true)
                alert.runModal()
            }
        }
    }
}
