import AppKit
import UniformTypeIdentifiers
import WebKit

struct Notice: Error {
    let message: String
    init(_ message: String) { self.message = message }
}

// WebKit promises and ScreenCaptureKit calls may not respond to cancellation.
// Resume the caller once, even if a framework callback arrives after the deadline.
@MainActor
func withDeadline<T>(_ operation: @escaping @MainActor () async throws -> T) async throws -> T {
    try await withCheckedThrowingContinuation { continuation in
        var pending = true
        let work = Task { @MainActor in
            do {
                let result = try await operation()
                guard pending else { return }
                pending = false
                continuation.resume(returning: result)
            } catch {
                guard pending else { return }
                pending = false
                continuation.resume(throwing: error)
            }
        }
        Task { @MainActor in
            try await Task.sleep(nanoseconds: 15_000_000_000)
            guard pending else { return }
            pending = false
            work.cancel()
            continuation.resume(throwing: Notice("Ask Cue timed out. Try again."))
        }
    }
}

@MainActor
final class AskWindow: NSObject, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    private let page: URL
    private let web: WKWebView
    private let defaults: UserDefaults
    let window: NSWindow
    let pinButton = NSButton(frame: .zero)
    let compactButton = NSButton(frame: .zero)
    private var compact: Bool
    private var frameKey: String { compact ? "AskCue.frame.compact" : "AskCue.frame.regular" }
    private enum PageState { case loading, ready, failed }
    private var state: PageState = .loading
    private var expectingPage = false
    private var fileTypes: [UTType] = []

    init(origin: URL, defaults: UserDefaults = .standard) {
        self.defaults = defaults
        compact = defaults.bool(forKey: "AskCue.compact")
        page = origin.appendingPathComponent("ask.html")
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        let frame = NSRect(x: 0, y: 0, width: 880, height: 660)
        web = WKWebView(frame: frame, configuration: configuration)
        window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .resizable],
                          backing: .buffered, defer: false)
        super.init()
        window.title = "Ask Cue"
        window.contentMinSize = NSSize(width: 420, height: 400)
        window.hidesOnDeactivate = false
        window.isRestorable = false
        window.contentView = web
        installControls()
        window.center()
        restoreFrame()
        window.delegate = self
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged(_:)),
            name: NSApplication.didChangeScreenParametersNotification, object: nil)
        web.navigationDelegate = self
        web.uiDelegate = self
        load()
    }

    private func installControls() {
        let accessory = NSTitlebarAccessoryViewController()
        accessory.layoutAttribute = .right
        let bar = NSView(frame: NSRect(x: 0, y: 0, width: 68, height: 22))
        for (index, button) in [compactButton, pinButton].enumerated() {
            button.frame = NSRect(x: CGFloat(index * 31), y: 0, width: 30, height: 22)
            button.autoresizingMask = [.minYMargin, .maxYMargin]
            button.isBordered = false
            button.imagePosition = .imageOnly
            button.setButtonType(.pushOnPushOff)
            button.target = self
            bar.addSubview(button)
        }
        compactButton.setAccessibilityLabel("Compact window")
        compactButton.action = #selector(toggleCompact)
        pinButton.setAccessibilityLabel("Keep on top")
        pinButton.action = #selector(togglePin)
        accessory.view = bar
        window.addTitlebarAccessoryViewController(accessory)
        setPinned(defaults.object(forKey: "AskCue.pinned") as? Bool ?? true)
        updateCompactButton()
    }

    @objc private func togglePin() {
        let pinned = pinButton.state == .on
        defaults.set(pinned, forKey: "AskCue.pinned")
        setPinned(pinned)
    }

    private func setPinned(_ pinned: Bool) {
        window.level = pinned ? .floating : .normal
        window.collectionBehavior = pinned ? [.canJoinAllSpaces, .fullScreenAuxiliary]
                                           : [.moveToActiveSpace, .fullScreenNone]
        pinButton.state = pinned ? .on : .off
        pinButton.toolTip = pinned ? "Unpin window" : "Keep on top"
        pinButton.image = NSImage(systemSymbolName: pinned ? "pin.fill" : "pin", accessibilityDescription: nil)
        pinButton.contentTintColor = pinned ? .controlAccentColor : .labelColor
    }

    private func updateCompactButton() {
        compactButton.state = compact ? .on : .off
        compactButton.toolTip = compact ? "Restore regular window" : "Compact window"
        let icon = compact ? "arrow.up.left.and.arrow.down.right" : "arrow.down.right.and.arrow.up.left"
        compactButton.image = NSImage(systemSymbolName: icon, accessibilityDescription: nil)
        compactButton.contentTintColor = compact ? .controlAccentColor : .labelColor
    }

    @objc private func toggleCompact() {
        saveFrame()
        compact.toggle()
        defaults.set(compact, forKey: "AskCue.compact")
        updateCompactButton()
        restoreFrame()
    }

    private func saveFrame() {
        defaults.set(NSStringFromRect(window.frame), forKey: frameKey)
    }

    func windowDidMove(_ notification: Notification) {
        if !window.inLiveResize { saveFrame() }
    }

    func windowDidResize(_ notification: Notification) {
        if !window.inLiveResize { saveFrame() }
    }

    func windowDidEndLiveResize(_ notification: Notification) { saveFrame() }

    private func restoreFrame() {
        var target = window.frame
        if let value = defaults.string(forKey: frameKey) {
            target = NSRectFromString(value)
        } else if compact, let screen = window.screen ?? NSScreen.main {
            let size = window.frameRect(forContentRect: NSRect(x: 0, y: 0, width: 420, height: 560)).size
            target = NSRect(x: screen.visibleFrame.maxX - size.width - 16, y: target.maxY - size.height,
                            width: size.width, height: size.height)
        }
        fitToDisplay(target)
    }

    @objc private func screensChanged(_ notification: Notification) {
        fitToDisplay(window.frame)
    }

    // A saved display may have moved or disconnected. Keep the title bar and
    // resize edges reachable without reordering the window or activating Cue.
    private func fitToDisplay(_ target: NSRect) {
        func overlap(_ visible: NSRect) -> CGFloat {
            let rect = visible.intersection(target)
            return rect.isNull ? 0 : rect.width * rect.height
        }
        let areas = NSScreen.screens.map { $0.visibleFrame }
        guard let best = areas.max(by: { overlap($0) < overlap($1) }) else { return }
        let area = overlap(best) > 0 ? best : (NSScreen.main?.visibleFrame ?? best)
        let minimum = window.frameRect(forContentRect: NSRect(origin: .zero, size: window.contentMinSize)).size
        let width = min(area.width, max(minimum.width, target.width))
        let height = min(area.height, max(minimum.height, target.height))
        let x = min(area.maxX - width, max(area.minX, target.minX))
        let y = min(area.maxY - height, max(area.minY, target.maxY - height))
        let frame = NSRect(x: x, y: y, width: width, height: height)
        if window.frame != frame { window.setFrame(frame, display: true) }
    }

    private func load() {
        state = .loading
        expectingPage = true
        web.load(URLRequest(url: page))
    }

    // Only WebKit gets the selected URL. The page reads one browser File,
    // and neither the page nor Codex can ask Swift to open a supplied path.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
        guard webView === web, state == .ready, web.url == page, frame.isMainFrame,
              window.isVisible, window.attachedSheet == nil, !fileTypes.isEmpty,
              !parameters.allowsDirectories, !parameters.allowsMultipleSelection else { return nil }
        let panel = NSOpenPanel()
        panel.prompt = "Attach"
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = false
        // Reuse the page's extension list as a picker filter. File contents
        // are validated separately before they can be attached.
        panel.allowedContentTypes = fileTypes
        guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url,
              url.isFileURL, state == .ready, web.url == page else { return nil }
        return [url]
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard expectingPage, action.targetFrame?.isMainFrame == true, action.request.url == page,
              action.request.httpMethod == "GET", !action.shouldPerformDownload
        else { return .cancel }
        expectingPage = false
        return .allow
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigation: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let response = navigation.response as? HTTPURLResponse
        let allowed = navigation.isForMainFrame && response?.url == page &&
            response?.statusCode == 200 && response?.mimeType == "text/html"
        return allowed ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView.url == page else { state = .failed; return }
        state = .ready
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if state == .loading { state = .failed }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if state == .loading { state = .failed }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        state = .failed
        hide()
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        hide()
        return false
    }

    var visible: Bool { window.isVisible }
    func hide() { window.orderOut(nil) }
    func reveal() {
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
    }

    private func invoke(_ body: String, _ arguments: [String: Any] = [:]) async throws -> [String: Any] {
        guard state == .ready, web.url == page else { throw Notice("Ask Cue is unavailable. Try opening it again.") }
        return try await withDeadline { [self] in
            let result = try await web.callAsyncJavaScript(body, arguments: arguments, in: nil, contentWorld: .page)
            return result as? [String: Any] ?? [:]
        }
    }

    func prepare(capture: Bool) async throws {
        if window.attachedSheet != nil { throw Notice("Finish choosing a file first.") }
        if state == .failed { load() }
        if state == .loading {
            do {
                try await withDeadline { [self] in
                    while state == .loading { try await Task.sleep(nanoseconds: 50_000_000) }
                }
            } catch {
                web.stopLoading()
                state = .failed
                throw error
            }
        }
        // Check in the same page world and at the same time as the real request.
        // A failed startup check must not permanently disable this window.
        let response: [String: Any]
        do {
            response = try await invoke("""
                const missing = ['apply','full','send'].filter(id => !document.getElementById(id));
                if (missing.length) return {code:'HTML', missing:missing.join(', ')};
                if (typeof window.createCueCrop !== 'function') return {code:'CROP_JS'};
                if (typeof window.cueAsk?.prepare !== 'function') return {code:'ASK_JS'};
                const result = await window.cueAsk.prepare(intent);
                return {...result, fileAccept: window.cueFileAccept || ''};
                """, ["intent": capture ? "capture" : "open"])
        } catch {
            if capture { await abortCapture() }
            throw error
        }
        guard response["ok"] as? Bool == true else {
            switch response["code"] as? String {
            case "HTML":
                let missing = response["missing"] as? String ?? "unknown"
                throw Notice("The Ask page is missing controls (\(missing)). Check the running checkout.")
            case "CROP_JS": throw Notice("The screenshot editor failed to load (ask-crop.js).")
            case "ASK_JS": throw Notice("The chat interface failed to start (ask.js).")
            case "MODE_BUSY": throw Notice("End the active Live session, replay or other Ask chat first. Paused Live sessions still count.")
            case "BUSY": throw Notice("Finish the current reply or crop before capturing again.")
            default: throw Notice("Ask Cue is offline. Check the desktop server and try again.")
            }
        }
        let accept = response["fileAccept"] as? String ?? ""
        fileTypes = accept.split(separator: ",").compactMap { UTType(filenameExtension: String($0.dropFirst())) }
    }

    @discardableResult
    func preview(png: Data, width: Int, height: Int) async throws -> Bool {
        let result = try await invoke("return await window.cueAsk.preview(frame)", [
            "frame": ["pngBase64": png.base64EncodedString(), "widthPx": width, "heightPx": height]
        ])
        let controlsVisible = result["controls"] as? Bool == true
        if ProcessInfo.processInfo.environment["CUE_DIAGNOSTICS"] == "1" {
            print(controlsVisible ?
                  "Cue 3: both crop actions are in the window." :
                  "Cue 3: crop actions missing or outside the window.")
        }
        guard result["ok"] as? Bool == true else {
            throw Notice("Ask Cue couldn’t display this capture. Check the display size and try again.")
        }
        return controlsVisible
    }

    func abortCapture() async {
        _ = try? await invoke("await window.cueAsk.abortCapture()")
    }
}
