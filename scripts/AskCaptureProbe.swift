// Local-only screen probe. No network, clipboard, or screenshot files.
import AppKit
import ScreenCaptureKit

@main
@MainActor
final class Probe: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private var preview: NSWindow?
    private var busy = false

    static func main() {
        let app = NSApplication.shared
        let delegate = Probe()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        item.button?.title = "Cue Test"
        let menu = NSMenu()
        menu.addItem(withTitle: "Capture Screen", action: #selector(capture), keyEquivalent: "").target = self
        menu.addItem(withTitle: "Quit Test", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "").target = NSApp
        item.menu = menu
        print("Click Cue Test in the menu bar → Capture Screen. Quit Test ends the probe.")
    }

    @objc private func capture() {
        guard !busy else { return }
        let cursor = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(cursor) }),
              let id = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        else { report("Could not identify the display."); return }
        preview?.close()
        preview = nil
        busy = true
        Task { @MainActor in
            defer { busy = false }
            do {
                if !CGPreflightScreenCaptureAccess() {
                    let granted = CGRequestScreenCaptureAccess()
                    report(granted ? "Click Capture Screen again." :
                        "Allow Cue Test in System Settings → Privacy & Security → Screen Recording. Quit Test and run the check again.")
                    return
                }
                try await Task.sleep(nanoseconds: 300_000_000)
                let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
                guard let display = content.displays.first(where: { $0.displayID == id.uint32Value })
                else { report("Display disconnected. Try again."); return }
                let filter = SCContentFilter(display: display, excludingWindows: [])
                let config = SCStreamConfiguration()
                config.width = Int((screen.frame.width * screen.backingScaleFactor).rounded())
                config.height = Int((screen.frame.height * screen.backingScaleFactor).rounded())
                config.showsCursor = false
                let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
                let size = NSSize(width: min(960, screen.visibleFrame.width * 0.8),
                                  height: min(600, screen.visibleFrame.height * 0.8))
                let window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                    styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false, screen: screen)
                window.isReleasedWhenClosed = false
                let view = NSImageView()
                view.imageScaling = .scaleProportionallyUpOrDown
                view.image = NSImage(cgImage: image, size: screen.frame.size)
                window.contentView = view
                window.title = "Local preview — \(image.width) × \(image.height) — Check edges and menu dismissal"
                preview = window
                window.center()
                NSApp.activate(ignoringOtherApps: true)
                window.makeKeyAndOrderFront(nil)
                print("Captured \(image.width) × \(image.height). Inspect preview locally. No image sent.")
            } catch { report(error.localizedDescription) }
        }
    }

    private func report(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
    }
}
