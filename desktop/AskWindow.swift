import AppKit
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
final class AskWindow: NSObject, WKNavigationDelegate, NSWindowDelegate {
    private let page: URL
    private let web: WKWebView
    private let window: NSWindow
    private enum PageState { case loading, ready, failed, incompatible }
    private var state: PageState = .loading
    private var expectingPage = false

    init(origin: URL) {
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
        window.delegate = self
        window.contentView = web
        window.center()
        web.navigationDelegate = self
        load()
    }

    private func load() {
        state = .loading
        expectingPage = true
        web.load(URLRequest(url: page))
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
        // Check the actual loaded document without claiming Ask or taking a screenshot.
        let check = """
        ['apply','full','send'].every(id => document.getElementById(id)) &&
        ['prepare','preview','abortCapture'].every(name => typeof window.cueAsk?.[name] === 'function')
        """
        webView.evaluateJavaScript(check) { [weak self] result, _ in
            guard let self, self.state == .loading else { return }
            let ready = (result as? Bool) == true
            self.state = ready ? .ready : .incompatible
            print(ready ? "Ask Cue: crop controls and chat loaded." :
                  "Ask Cue: missing crop controls or chat bridge. Check this checkout and run npm ci.")
        }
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
        if state == .incompatible {
            throw Notice("This Ask window did not load the crop controls and chat. Quit Cue, run npm ci in the updated checkout and restart.")
        }
        let response: [String: Any]
        do {
            response = try await invoke("return await window.cueAsk.prepare(intent)",
                                        ["intent": capture ? "capture" : "open"])
        } catch {
            if capture { await abortCapture() }
            throw error
        }
        guard response["ok"] as? Bool == true else {
            switch response["code"] as? String {
            case "MODE_BUSY": throw Notice("End Live, including paused sessions and replays, before opening Ask Cue.")
            case "BUSY": throw Notice("Finish the current reply or crop before capturing again.")
            default: throw Notice("Ask Cue is offline. Check the desktop server and try again.")
            }
        }
    }

    func preview(png: Data, width: Int, height: Int) async throws {
        let result = try await invoke("return await window.cueAsk.preview(frame)", [
            "frame": ["pngBase64": png.base64EncodedString(), "widthPx": width, "heightPx": height]
        ])
        if ProcessInfo.processInfo.environment["CUE_DIAGNOSTICS"] == "1" {
            print((result["controls"] as? Bool) == true ?
                  "Cue 3: both crop actions are in the window." :
                  "Cue 3: crop actions missing or outside the window.")
        }
        guard result["ok"] as? Bool == true else {
            throw Notice("Ask Cue couldn’t display this capture. Check the display size and try again.")
        }
    }

    func abortCapture() async {
        _ = try? await invoke("await window.cueAsk.abortCapture()")
    }
}
