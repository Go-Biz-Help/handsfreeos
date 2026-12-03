import SwiftUI
import WidgetKit
import XCTest

@testable import WidgetViews

/// Draws every iPhone widget, at each size it comes in, light and dark, from the showcase day (showcase.json, which
/// core builds: apps/mobile/src/widgets/__tests__/showcase.ts), into out/ as PNGs. The widgets' own views draw them;
/// only the 16-point margins and the rounded corners, which WidgetKit adds, come from here.
final class WidgetPictures: XCTestCase {
  private static let root = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  private static let out = root.appendingPathComponent("out")

  private struct Showcase: Decodable {
    let named: WidgetsData
    let hidden: WidgetsData
  }

  /// An iPhone 16 Pro's widget sizes, in points.
  private static func size(_ family: WidgetFamily) -> CGSize {
    switch family {
    case .systemSmall: return CGSize(width: 170, height: 170)
    case .systemMedium: return CGSize(width: 364, height: 170)
    case .systemLarge: return CGSize(width: 364, height: 382)
    case .accessoryRectangular: return CGSize(width: 172, height: 76)
    case .accessoryCircular: return CGSize(width: 76, height: 76)
    case .accessoryInline: return CGSize(width: 260, height: 26)
    default: return CGSize(width: 364, height: 382)
    }
  }

  private static func name(_ family: WidgetFamily) -> String {
    switch family {
    case .systemSmall: return "small"
    case .systemMedium: return "medium"
    case .systemLarge: return "large"
    case .accessoryRectangular: return "rectangular"
    case .accessoryCircular: return "circular"
    case .accessoryInline: return "inline"
    default: return "other"
    }
  }

  @MainActor
  func testDrawEveryWidget() throws {
    let json = try Data(contentsOf: Self.root.appendingPathComponent("showcase.json"))
    let showcase = try JSONDecoder().decode(Showcase.self, from: json)
    try? FileManager.default.removeItem(at: Self.out)
    try FileManager.default.createDirectory(at: Self.out, withIntermediateDirectories: true)

    func entry(_ data: WidgetsData) -> HfosEntry {
      HfosEntry(date: Date(), state: .ready(data, data.moments[0].face, redact: false))
    }
    let named = entry(showcase.named)
    let hidden = entry(showcase.hidden)

    let home: [(String, [WidgetFamily], (HfosEntry) -> AnyView)] = [
      ("myday", [.systemLarge], { AnyView(MyDayView(entry: $0)) }),
      ("today", [.systemSmall, .systemMedium, .systemLarge], { AnyView(TodayView(entry: $0)) }),
      ("needs", [.systemSmall, .systemMedium, .systemLarge], { AnyView(NeedsView(entry: $0)) }),
      ("quick", [.systemMedium], { AnyView(QuickView(entry: $0)) }),
      ("money", [.systemSmall, .systemMedium], { AnyView(MoneyView(entry: $0)) }),
      ("outreach", [.systemSmall, .systemMedium], { AnyView(OutreachView(entry: $0)) }),
      ("ask", [.systemSmall], { AnyView(AskView(entry: $0)) }),
    ]
    for (kind, families, view) in home {
      for family in families {
        for dark in [false, true] {
          try save(view(named), family, dark: dark, as: "\(kind)-\(Self.name(family))-\(dark ? "dark" : "light")")
        }
      }
    }

    // Hide names on widgets, and a locked phone (iOS hides what the widget marks private).
    try save(AnyView(TodayView(entry: hidden)), .systemMedium, dark: false, as: "today-medium-light-hidenames")
    try save(AnyView(NeedsView(entry: hidden)), .systemMedium, dark: false, as: "needs-medium-light-hidenames")
    try save(
      AnyView(TodayView(entry: named).redacted(reason: .privacy)), .systemMedium, dark: false,
      as: "today-medium-light-locked"
    )
    // Larger text (Settings → Display & Brightness → Text Size), where crowded words show first: the buttons' labels
    // ran together here before they took two lines.
    try save(AnyView(MyDayView(entry: named)), .systemLarge, dark: true, as: "myday-large-dark-largertext",
             text: .xxLarge)
    try save(AnyView(MyDayView(entry: named)), .systemLarge, dark: true, as: "myday-large-dark-largesttext",
             text: .accessibility2)
    try save(AnyView(QuickView(entry: named)), .systemMedium, dark: true, as: "quick-medium-dark-largertext",
             text: .xxLarge)
    // Before anyone has signed in.
    try save(AnyView(TodayView(entry: HfosEntry(date: Date(), state: .missing))), .systemSmall, dark: false,
             as: "today-small-light-signedout")

    // The lock screen: white on the wallpaper.
    let lock: [(String, WidgetFamily, AnyView)] = [
      ("lock", .accessoryRectangular, AnyView(LockView(entry: named))),
      ("lock", .accessoryCircular, AnyView(LockView(entry: named))),
      ("lock", .accessoryInline, AnyView(LockView(entry: named))),
      ("ask", .accessoryCircular, AnyView(AskView(entry: named))),
    ]
    for (kind, family, view) in lock {
      try save(view, family, dark: true, as: "\(kind)-\(Self.name(family))", lockScreen: true)
    }
  }

  @MainActor
  private func save(
    _ view: AnyView, _ family: WidgetFamily, dark: Bool, as name: String, lockScreen: Bool = false,
    text: DynamicTypeSize = .large
  ) throws {
    let size = Self.size(family)
    let drawn = view
      .environment(\.pictureFamily, family)
      .environment(\.dynamicTypeSize, text)
      .environment(\.colorScheme, dark ? .dark : .light)
      .environment(\.timeZone, TimeZone(identifier: "America/Chicago")!)
      .environment(\.locale, Locale(identifier: "en_US"))
      .foregroundStyle(lockScreen ? Color.white : Color.primary)
      .frame(width: size.width, height: size.height)
      // The lock screen's round widgets sit on a frosted disc that only the lock screen draws.
      .background(family == .accessoryCircular ? Circle().fill(Color.white.opacity(0.18)) : nil)
      .clipShape(RoundedRectangle(cornerRadius: lockScreen ? 0 : 22, style: .continuous))

    let renderer = ImageRenderer(content: drawn)
    renderer.scale = 3
    guard let png = renderer.uiImage?.pngData() else {
      XCTFail("\(name) didn't draw")
      return
    }
    try png.write(to: Self.out.appendingPathComponent("\(name).png"))
  }
}
