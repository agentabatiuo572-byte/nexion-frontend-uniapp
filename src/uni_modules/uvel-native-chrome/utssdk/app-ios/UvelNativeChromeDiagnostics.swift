import UIKit
import WebKit

// Test packages only (bundle id ending in .test): Safari can inspect every page WebView, and a failed page-level mount
// still shows the system controls from a key-window overlay so one build can answer the device questions.
extension UvelNativeChrome {
    static let testBuild = Bundle.main.bundleIdentifier?.hasSuffix(".test") == true

    static func makeInspectable() {
        guard testBuild, #available(iOS 16.4, *) else { return }
        for webView in webViews() where !webView.isInspectable {
            webView.isInspectable = true
            trace("inspectable \(chain(webView)) url=\(webView.url?.absoluteString ?? "-")")
        }
    }

    @available(iOS 26.0, *)
    static func windowFallback(_ host: String, _ state: [String: Any], _ views: [WKWebView], failure: String) -> Bool {
        guard testBuild, let webView = views.last(where: { $0.window != nil && !$0.isHidden }) ?? views.first(where: { $0.window != nil }),
              let window = webView.window else { return false }
        let chrome = ChromeHost(id: host, webView: webView, parent: window)
        chrome.fixedSlots = fallbackSlots(window, state)
        chrome.reason = "diag-window-fallback (\(failure), candidates=\(views.count))"
        trace("window fallback \(host) after \(failure) chain=\(chain(webView))")
        hosts[host] = chrome
        chrome.apply(state)
        return true
    }

    // Approximates the chassis layout in window points: header row under the status bar, rail 22pt above the bottom.
    static func fallbackSlots(_ window: UIWindow, _ state: [String: Any]) -> [String: CGRect] {
        let width = window.bounds.width, height = window.bounds.height, top = window.safeAreaInsets.top
        let rail: CGFloat = width >= 414 ? 68 : width >= 390 ? 64 : width >= 375 ? 62 : width >= 360 ? 60 : 56
        let keys = (state["buttons"] as? [[String: Any]] ?? []).compactMap { $0["key"] as? String }
        var slots: [String: CGRect] = [:]
        if !((state["tabs"] as? [Any]) ?? []).isEmpty {
            slots["tabbar"] = CGRect(x: 12, y: height - 22 - rail, width: width - 24, height: rail)
            slots["bell"] = CGRect(x: width - 16 - 44, y: top + 6, width: 44, height: 44)
            for key in ["search", "scan"] where keys.contains(key) {
                slots[key] = CGRect(x: width - 16 - 44 - 8 - 44, y: top + 6, width: 44, height: 44)
            }
        } else {
            if keys.contains("back") { slots["back"] = CGRect(x: 16, y: top + 4, width: 36, height: 36) }
            slots["navbell"] = CGRect(x: width - 16 - 36, y: top + 4, width: 36, height: 36)
        }
        return slots
    }
}
