import UIKit
import WebKit

// UIKit chrome for the App shell on iOS 26+: a standalone UITabBar and round glass header buttons placed over the
// page's own WKWebView (a sibling above it in the same container). JS owns routing and every label; this side draws,
// reports taps and reports the frames it used. Any failure is reported and the page keeps its web chrome.
public final class UvelNativeChrome: NSObject {
    private static var listener: ((String) -> Void)?
    private static var pending: [String: [String: Any]] = [:]
    static var hosts: [String: AnyObject] = [:]

    static func trace(_ message: @autoclosure () -> String) { NSLog("[uvel-native-chrome] %@", message()) }

    static func emit(_ value: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: value),
              let text = String(data: data, encoding: .utf8) else { return }
        trace("event \(text)")
        listener?(text)
    }

    private static func parse(_ payload: String) -> [String: Any]? {
        guard let data = payload.data(using: .utf8) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private static func validHost(_ value: Any?) -> String? {
        guard let host = value as? String,
              host.range(of: "^[A-Za-z0-9_-]{1,80}$", options: .regularExpression) != nil else { return nil }
        return host
    }

    static func webViews() -> [WKWebView] {
        var found: [WKWebView] = []
        func walk(_ view: UIView) {
            if let webView = view as? WKWebView { found.append(webView); return }
            view.subviews.forEach(walk)
        }
        for scene in UIApplication.shared.connectedScenes {
            (scene as? UIWindowScene)?.windows.forEach(walk)
        }
        return found
    }

    static func chain(_ view: UIView?) -> String {
        var names: [String] = []
        var current = view
        while let item = current, names.count < 10 {
            names.append(String(describing: type(of: item)))
            current = item.superview
        }
        return names.joined(separator: ">")
    }

    public static func probe() -> String {
        DispatchQueue.main.async { makeInspectable() }
        trace("probe system=\(UIDevice.current.systemVersion) bundle=\(Bundle.main.bundleIdentifier ?? "-")")
        if #available(iOS 26.0, *) { return "{\"supported\":true}" }
        return "{\"supported\":false,\"reason\":\"ios-below-26\"}"
    }

    public static func listen(_ callback: @escaping (String) -> Void) {
        DispatchQueue.main.async { listener = callback }
    }

    public static func mount(_ payload: String) {
        DispatchQueue.main.async {
            makeInspectable()
            guard let state = parse(payload), let host = validHost(state["host"]) else { return }
            guard #available(iOS 26.0, *) else {
                emit(["type": "failed", "host": host, "reason": "ios-below-26"])
                return
            }
            if let chrome = hosts[host] as? ChromeHost { chrome.apply(state); return }
            pending[host] = state
            trace("mount \(host)")
            locate(host, attempt: 0)
        }
    }

    public static func update(_ payload: String) {
        DispatchQueue.main.async {
            guard let state = parse(payload), let host = validHost(state["host"]) else { return }
            if pending[host] != nil { pending[host] = state; return }
            guard #available(iOS 26.0, *), let chrome = hosts[host] as? ChromeHost else { return }
            chrome.apply(state)
        }
    }

    public static func unmount(_ host: String) {
        DispatchQueue.main.async {
            pending[host] = nil
            guard #available(iOS 26.0, *), let chrome = hosts[host] as? ChromeHost else { return }
            trace("unmount \(host)")
            chrome.detach()
            hosts[host] = nil
        }
    }

    // The page's view layer renders the chassis root with this ID; only the WebView holding it is the host.
    // The DOM may still be on its way when the logic layer asks, so a few short retries come before failure.
    @available(iOS 26.0, *)
    private static func locate(_ host: String, attempt: Int) {
        guard pending[host] != nil else { return }
        let views = webViews()
        let script = "document.getElementById(\"\(host)\") ? 1 : 0"
        var remaining = views.count
        var matches: [WKWebView] = []
        let finish = {
            guard let state = pending[host] else { return }
            trace("locate \(host) attempt=\(attempt) candidates=\(views.count) matches=\(matches.count)")
            if matches.count == 1, let webView = matches.first, webView.superview != nil {
                pending[host] = nil
                let chrome = ChromeHost(id: host, webView: webView, parent: webView.superview!)
                hosts[host] = chrome
                chrome.apply(state)
                return
            }
            if matches.isEmpty && attempt < 40 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { locate(host, attempt: attempt + 1) }
                return
            }
            pending[host] = nil
            let reason = matches.count > 1 ? "ambiguous-host" : matches.isEmpty ? "no-host-match" : "no-superview"
            if windowFallback(host, state, views, failure: reason) { return }
            emit(["type": "failed", "host": host, "reason": reason, "candidates": views.count,
                  "chain": chain(matches.first ?? views.last)])
        }
        if views.isEmpty { finish(); return }
        for webView in views {
            webView.evaluateJavaScript(script) { result, _ in
                trace("candidate \(String(describing: type(of: webView))) url=\(webView.url?.absoluteString ?? "-") title=\(webView.title ?? "-") match=\(String(describing: result))")
                if (result as? NSNumber)?.intValue == 1 { matches.append(webView) }
                remaining -= 1
                if remaining == 0 { finish() }
            }
        }
    }
}

// Touches outside the controls fall through to the page.
final class ChromePassthroughView: UIView {
    var resized: (() -> Void)?
    private var lastSize = CGSize.zero
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let view = super.hitTest(point, with: event)
        return view === self ? nil : view
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        if bounds.size != lastSize { lastSize = bounds.size; resized?() }
    }
}

// The web rail sits above the home indicator already; the bar must not add that inset a second time.
final class ChromeTabBar: UITabBar {
    override var safeAreaInsets: UIEdgeInsets { .zero }
    /// The glass capsule the system drew, in the bar's coordinates (its wide top-level subviews).
    var drawnCapsule: CGRect {
        subviews.filter { !$0.isHidden && $0.bounds.width > bounds.width / 2 }.reduce(CGRect.null) { $0.union($1.frame) }
    }
    // The bar is larger than its capsule; touches outside the capsule belong to the page.
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        let capsule = drawnCapsule
        return capsule.isNull ? super.point(inside: point, with: event) : capsule.contains(point)
    }
}

// A 36pt sub-page circle keeps the web page's 44pt hit area.
final class ChromeButton: UIButton {
    var hitOutset: CGFloat = 0
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        bounds.insetBy(dx: -hitOutset, dy: -hitOutset).contains(point)
    }
}

enum ChromeIcons {
    // The App shell's outline icons (app-chassis.vue), arcs flattened to cubic curves on the same 24-unit grid.
    static let paths: [String: String] = [
        "home": "M3 10.5L11.2 3.2C11.656 2.793 12.344 2.793 12.8 3.2L21 10.5M5 9.5L5 20C5 20.552 5.448 21 6 21L9 21L9 15L15 15L15 21L18 21C18.552 21 19 20.552 19 20L19 9.5",
        "earn": "M13 2L4.5 13.5L11 13.5L10 22L19.5 10L13 10Z",
        "store": "M5 8L19 8L18 20C18 20.552 17.552 21 17 21L7 21C6.448 21 6 20.552 6 20ZM9 8L9 6C9 4.343 10.343 3 12 3C13.657 3 15 4.343 15 6L15 8",
        "team": "M16 20L16 18C16 15.791 14.209 14 12 14L6 14C3.791 14 2 15.791 2 18L2 20M9 11C10.933 11 12.5 9.433 12.5 7.5C12.5 5.567 10.933 4 9 4C7.067 4 5.5 5.567 5.5 7.5C5.5 9.433 7.067 11 9 11M22 20L22 18C21.967 16.203 20.74 14.649 19 14.2",
        "me": "M20 21L20 19C20 16.791 18.209 15 16 15L8 15C5.791 15 4 16.791 4 19L4 21M12 11C14.209 11 16 9.209 16 7C16 4.791 14.209 3 12 3C9.791 3 8 4.791 8 7C8 9.209 9.791 11 12 11",
        "scan": "M8 3L5 3C3.895 3 3 3.895 3 5L3 8M16 3L19 3C20.105 3 21 3.895 21 5L21 8M21 16L21 19C21 20.105 20.105 21 19 21L16 21M8 21L5 21C3.895 21 3 20.105 3 19L3 16M3 12L21 12",
        "search": "M4 11C4 14.866 7.134 18 11 18C14.866 18 18 14.866 18 11C18 7.134 14.866 4 11 4C7.134 4 4 7.134 4 11ZM20 20L16.5 16.5",
        "bell": "M18 8C18 4.686 15.314 2 12 2C8.686 2 6 4.686 6 8C6 15 3 17 3 17L21 17C21 17 18 15 18 8M13.7 21C13.335 21.588 12.692 21.946 12 21.946C11.308 21.946 10.665 21.588 10.3 21",
        "back": "M15 18L9 12L15 6",
    ]

    static func path(_ d: String) -> UIBezierPath {
        let path = UIBezierPath()
        var command: Character?
        var numbers: [CGFloat] = []
        func flush() {
            switch command {
            case "M" where numbers.count == 2: path.move(to: CGPoint(x: numbers[0], y: numbers[1]))
            case "L" where numbers.count == 2: path.addLine(to: CGPoint(x: numbers[0], y: numbers[1]))
            case "C" where numbers.count == 6:
                path.addCurve(to: CGPoint(x: numbers[4], y: numbers[5]),
                              controlPoint1: CGPoint(x: numbers[0], y: numbers[1]),
                              controlPoint2: CGPoint(x: numbers[2], y: numbers[3]))
            case "Z": path.close()
            default: break
            }
            numbers = []
        }
        var token = ""
        for character in d + " " {
            if "MLCZ".contains(character) || character == " " {
                if let value = Double(token) { numbers.append(CGFloat(value)) }
                token = ""
                if character != " " { flush(); command = character }
            } else {
                token.append(character)
            }
        }
        flush()
        return path
    }

    static func image(_ key: String, size: CGFloat, stroke: CGFloat) -> UIImage {
        let path = self.path(paths[key] ?? "")
        let scale = size / 24
        path.apply(CGAffineTransform(scaleX: scale, y: scale))
        path.lineWidth = stroke * scale
        path.lineCapStyle = .round
        path.lineJoinStyle = .round
        let image = UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { _ in
            UIColor.black.setStroke()
            path.stroke()
        }
        return image.withRenderingMode(.alwaysTemplate)
    }
}

// Colours come from the page's resolved CSS tokens, so they follow the theme and the design tokens.
enum ChromeColor {
    static func parse(_ css: Any?) -> UIColor? {
        guard var text = (css as? String)?.trimmingCharacters(in: .whitespaces).lowercased(), !text.isEmpty else { return nil }
        if text.hasPrefix("#") {
            text.removeFirst()
            if text.count == 3 { text = text.map { "\($0)\($0)" }.joined() }
            guard text.count == 6 || text.count == 8, let value = UInt64(text, radix: 16) else { return nil }
            let rgba = text.count == 6 ? (value << 8) | 0xFF : value
            return UIColor(red: CGFloat((rgba >> 24) & 0xFF) / 255, green: CGFloat((rgba >> 16) & 0xFF) / 255,
                           blue: CGFloat((rgba >> 8) & 0xFF) / 255, alpha: CGFloat(rgba & 0xFF) / 255)
        }
        guard text.hasPrefix("rgb"), let open = text.firstIndex(of: "("), let close = text.lastIndex(of: ")") else { return nil }
        let parts = text[text.index(after: open)..<close]
            .split(whereSeparator: { $0 == "," || $0 == " " || $0 == "/" })
            .compactMap { Double($0) }
        guard parts.count >= 3 else { return nil }
        return UIColor(red: CGFloat(parts[0]) / 255, green: CGFloat(parts[1]) / 255, blue: CGFloat(parts[2]) / 255,
                       alpha: CGFloat(parts.count > 3 ? parts[3] : 1))
    }
}

@available(iOS 26.0, *)
final class ChromeHost: NSObject, UITabBarDelegate {
    private static let tabKeys = ["home", "earn", "store", "team", "me"]
    private static let buttonIcons: [String: (icon: String, size: CGFloat, stroke: CGFloat, action: String)] = [
        "search": ("search", 20, 1.8, "search"),
        "scan": ("scan", 20, 1.8, "scan"),
        "bell": ("bell", 20, 1.8, "notifications"),
        "back": ("back", 16, 2, "back"),
        "navbell": ("bell", 18, 1.8, "notifications"),
    ]

    let id: String
    private weak var webView: WKWebView?
    private let container = ChromePassthroughView()
    private var tabBar: ChromeTabBar?
    private var tabLabels: [String] = []
    private var buttons: [String: ChromeButton] = [:]
    private var buttonOrder: [String] = []
    private var badge: UILabel?
    private var dot: UIView?
    private var state: [String: Any] = [:]
    private var slots: [String: CGRect] = [:]
    private var domSlots: [String: [Double]] = [:]
    private var colors: [String: Any] = [:]
    private var measuring = false
    private var measureAgain = false
    private var reported = false
    private var lastReport = ""
    private var settle = 0
    private var slotRetries = 0
    var fixedSlots: [String: CGRect]?
    var reason = "mounted"

    init(id: String, webView: WKWebView, parent: UIView) {
        self.id = id
        self.webView = webView
        super.init()
        container.isHidden = true
        container.translatesAutoresizingMaskIntoConstraints = false
        if webView.superview === parent { parent.insertSubview(container, aboveSubview: webView) } else { parent.addSubview(container) }
        NSLayoutConstraint.activate([
            container.leadingAnchor.constraint(equalTo: webView.leadingAnchor),
            container.trailingAnchor.constraint(equalTo: webView.trailingAnchor),
            container.topAnchor.constraint(equalTo: webView.topAnchor),
            container.bottomAnchor.constraint(equalTo: webView.bottomAnchor),
        ])
        container.resized = { [weak self] in self?.measure() }
        parent.layoutIfNeeded()
        UvelNativeChrome.trace("attached \(id) chain=\(UvelNativeChrome.chain(webView))")
    }

    func detach() {
        container.removeFromSuperview()
    }

    func apply(_ next: [String: Any]) {
        state = next
        let dark = (next["theme"] as? String) == "dark"
        container.overrideUserInterfaceStyle = dark ? .dark : .light
        let shown = next["shown"] as? Bool == true
        let interactive = next["interactive"] as? Bool == true
        if container.isHidden == shown { UvelNativeChrome.trace("\(shown ? "restore" : "withdraw") \(id) reason=\(next["reason"] as? String ?? "-")") }
        container.isHidden = !shown
        container.isUserInteractionEnabled = interactive
        container.accessibilityElementsHidden = !interactive
        buildTabBar(next["tabs"] as? [[String: Any]] ?? [])
        buildButtons(next["buttons"] as? [[String: Any]] ?? [])
        if let tabBar, let selected = next["selected"] as? String, let index = Self.tabKeys.firstIndex(of: selected),
           let items = tabBar.items, index < items.count, tabBar.selectedItem !== items[index] {
            tabBar.selectedItem = items[index]
        }
        layout()
        slotRetries = 0
        measure()
        // JS pushes state before its DOM patch (and the theme attribute) reaches the page: measure once more after it lands.
        settle += 1
        let generation = settle
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            if let self, self.settle == generation { self.measure() }
        }
    }

    private func buildTabBar(_ tabs: [[String: Any]]) {
        let labels = tabs.compactMap { $0["label"] as? String }
        if tabs.isEmpty {
            tabBar?.removeFromSuperview(); tabBar = nil; tabLabels = []
            return
        }
        let bar = tabBar ?? {
            let bar = ChromeTabBar()
            bar.delegate = self
            bar.items = Self.tabKeys.enumerated().map { index, key in
                let item = UITabBarItem(title: nil, image: ChromeIcons.image(key, size: 22, stroke: 1.8),
                                        selectedImage: ChromeIcons.image(key, size: 22, stroke: 2.3))
                item.tag = index
                return item
            }
            container.addSubview(bar)
            tabBar = bar
            return bar
        }()
        if labels != tabLabels, let items = bar.items {
            tabLabels = labels
            for (index, item) in items.enumerated() where index < labels.count { item.accessibilityLabel = labels[index] }
        }
    }

    private func buildButtons(_ list: [[String: Any]]) {
        let keys = list.compactMap { $0["key"] as? String }.filter { Self.buttonIcons[$0] != nil }
        if keys != buttonOrder {
            buttons.values.forEach { $0.removeFromSuperview() }
            buttons = [:]
            buttonOrder = keys
            for key in keys {
                guard let spec = Self.buttonIcons[key] else { continue }
                var configuration = UIButton.Configuration.glass()
                configuration.image = ChromeIcons.image(spec.icon, size: spec.size, stroke: spec.stroke)
                configuration.cornerStyle = .capsule
                configuration.contentInsets = .zero
                let button = ChromeButton(configuration: configuration)
                button.addAction(UIAction { [weak self] _ in self?.send(spec.action, tab: nil) }, for: .primaryActionTriggered)
                container.addSubview(button)
                buttons[key] = button
            }
        }
        var badgeText = ""
        var showDot = false
        for entry in list {
            guard let key = entry["key"] as? String, let button = buttons[key] else { continue }
            button.accessibilityLabel = entry["label"] as? String
            if let text = entry["badge"] as? String, !text.isEmpty { badgeText = text }
            if entry["dot"] as? Bool == true { showDot = true }
        }
        if badgeText.isEmpty { badge?.removeFromSuperview(); badge = nil } else {
            let label = badge ?? UILabel()
            label.text = badgeText
            label.font = .systemFont(ofSize: 10.5, weight: .semibold)
            label.textAlignment = .center
            label.isAccessibilityElement = false
            label.isUserInteractionEnabled = false
            label.layer.cornerRadius = 8
            label.layer.masksToBounds = true
            if badge == nil { container.addSubview(label); badge = label }
        }
        if !showDot { dot?.removeFromSuperview(); dot = nil } else if dot == nil {
            let view = UIView()
            view.isUserInteractionEnabled = false
            view.layer.cornerRadius = 3
            container.addSubview(view)
            dot = view
        }
    }

    // Placeholder rects stay in the web layout (hidden), so the page keeps every measured position it already had.
    func measure() {
        if let fixedSlots {
            slots = fixedSlots.mapValues { container.convert($0, from: nil) }
            layout()
            report(scale: 1)
            return
        }
        guard let webView else { return }
        if measuring { measureAgain = true; return }
        measuring = true
        let script = """
        (function(){var r=document.getElementById("\(id)");if(!r)return null;var o={vw:innerWidth,slots:{},colors:{}};\
        var s=r.querySelectorAll('[data-native-slot]');for(var i=0;i<s.length;i++){var e=s[i];if(!e.getClientRects().length)continue;\
        var b=e.getBoundingClientRect();o.slots[e.getAttribute('data-native-slot')]=[b.left,b.top,b.width,b.height];}\
        var c=getComputedStyle(r);['--v5-brand','--v5-ink-2','--ui-unread-badge','--ui-unread-badge-ink','--ui-unread-dot'].forEach(function(k){o.colors[k]=c.getPropertyValue(k).trim();});\
        return JSON.stringify(o);})()
        """
        webView.evaluateJavaScript(script) { [weak self] result, _ in
            guard let self else { return }
            self.measuring = false
            if let text = result as? String, let data = text.data(using: .utf8),
               let info = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] {
                self.read(info, from: webView)
            } else if !self.reported {
                self.reported = true
                UvelNativeChrome.emit(["type": "failed", "host": self.id, "reason": "measure-failed", "chain": UvelNativeChrome.chain(webView)])
            }
            if self.measureAgain { self.measureAgain = false; self.measure() }
        }
    }

    private func read(_ info: [String: Any], from webView: WKWebView) {
        let width = info["vw"] as? Double ?? 0
        let scale = width > 0 ? webView.bounds.width / CGFloat(width) : 1
        let inset = webView.scrollView.adjustedContentInset
        var next: [String: CGRect] = [:]
        domSlots = [:]
        for (key, value) in info["slots"] as? [String: Any] ?? [:] {
            guard let rect = value as? [Double], rect.count == 4 else { continue }
            domSlots[key] = rect
            let local = CGRect(x: inset.left + CGFloat(rect[0]) * scale, y: inset.top + CGFloat(rect[1]) * scale,
                               width: CGFloat(rect[2]) * scale, height: CGFloat(rect[3]) * scale)
            next[key] = webView.convert(local, to: container)
        }
        slots = next
        colors = info["colors"] as? [String: Any] ?? [:]
        layout()
        // A control whose placeholder has not rendered yet stays hidden; keep looking for a while, and only report the
        // mount once every requested control has its place.
        let missing = (tabBar != nil && next["tabbar"] == nil ? ["tabbar"] : []) + buttonOrder.filter { next[$0] == nil }
        if !missing.isEmpty {
            if slotRetries < 15 {
                slotRetries += 1
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.measure() }
                if !reported { return }
            } else if !reported {
                reported = true
                UvelNativeChrome.emit(["type": "failed", "host": id, "reason": "missing-slot:" + missing.joined(separator: ","),
                                       "chain": UvelNativeChrome.chain(webView)])
                return
            }
        }
        report(scale: scale)
    }

    func layout() {
        let brand = ChromeColor.parse(colors["--v5-brand"]) ?? .tintColor
        let ink = ChromeColor.parse(colors["--v5-ink-2"]) ?? .secondaryLabel
        if let tabBar {
            tabBar.tintColor = brand
            tabBar.unselectedItemTintColor = ink
            tabBar.isHidden = slots["tabbar"] == nil
            // The system draws its own capsule at its own height: centre that height on the web rail it replaces.
            // The system floats its capsule inside the bar (side and bottom margins) and caps its height.
            // Give it room, read where it drew, then size the bar so the capsule spans the web rail's width
            // and sits on the rail's centre line.
            if let frame = slots["tabbar"] {
                tabBar.frame = frame.insetBy(dx: -40, dy: -40)
                tabBar.layoutIfNeeded()
                let drawn = tabBar.drawnCapsule
                if !drawn.isNull {
                    let left = drawn.minX, right = tabBar.bounds.width - drawn.maxX
                    tabBar.frame = CGRect(x: frame.minX - left, y: frame.midY - drawn.midY,
                                          width: frame.width + left + right, height: tabBar.bounds.height)
                    tabBar.layoutIfNeeded()
                    let placed = tabBar.drawnCapsule
                    if !placed.isNull { tabBar.frame.origin.y += frame.midY - tabBar.convert(placed, to: container).midY }
                } else {
                    tabBar.frame = frame
                }
            }
        }
        for (key, button) in buttons {
            button.configuration?.baseForegroundColor = ink
            button.isHidden = slots[key] == nil
            guard let frame = slots[key] else { continue }
            button.frame = frame
            button.hitOutset = max(0, (44 - min(frame.width, frame.height)) / 2)
        }
        if let badge, let bell = buttons["bell"] {
            badge.backgroundColor = ChromeColor.parse(colors["--ui-unread-badge"])
            badge.textColor = ChromeColor.parse(colors["--ui-unread-badge-ink"])
            let width = max(16, badge.intrinsicContentSize.width + 8)
            badge.frame = CGRect(x: bell.frame.maxX - 4 - width, y: bell.frame.minY + 4, width: width, height: 16)
            badge.isHidden = bell.isHidden
        }
        if let dot, let bell = buttons["navbell"] {
            dot.backgroundColor = ChromeColor.parse(colors["--ui-unread-dot"])
            dot.frame = CGRect(x: bell.frame.maxX - 4 - 6, y: bell.frame.minY + 4, width: 6, height: 6)
            dot.isHidden = bell.isHidden
        }
    }

    private func report(scale: CGFloat) {
        let key = tabBar != nil ? "tabbar" : buttonOrder.last ?? ""
        let view: UIView? = tabBar ?? buttons[key]
        let frame = view.map { container.convert($0.frame, to: nil) } ?? .null
        let bar = frame.isNull ? [] : [frame.minX, frame.minY, frame.width, frame.height].map { Double($0) }
        let event: [String: Any] = ["type": reported ? "layout" : "mounted", "host": id, "reason": reason,
                                    "chain": UvelNativeChrome.chain(webView), "slot": key, "bar": bar,
                                    "dom": domSlots[key] ?? [], "scale": Double(scale)]
        let signature = "\(bar)|\(domSlots[key] ?? [])"
        guard !reported || signature != lastReport else { return }
        reported = true
        lastReport = signature
        UvelNativeChrome.trace("frames \(id) native=\(bar) dom=\(domSlots[key] ?? []) scale=\(scale)")
        UvelNativeChrome.emit(event)
    }

    private func send(_ action: String, tab: String?) {
        guard container.isUserInteractionEnabled, !container.isHidden else { return }
        var event: [String: Any] = ["type": "action", "host": id, "action": action]
        if let tab { event["tab"] = tab }
        UvelNativeChrome.trace("action \(id) \(action) \(tab ?? "")")
        UvelNativeChrome.emit(event)
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard item.tag >= 0, item.tag < Self.tabKeys.count else { return }
        send("tab", tab: Self.tabKeys[item.tag])
    }
}
