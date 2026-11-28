// swift-tools-version:5.9
import PackageDescription

// Pictures of the iPhone widgets (docs/phone-widgets.md, "Pictures of the widgets"). render.sh copies the widgets'
// own Swift (apps/mobile/targets/widgets) into Sources/WidgetViews, and the test draws each one from showcase.json.
let package = Package(
  name: "WidgetPictures",
  platforms: [.iOS(.v17)],
  products: [.library(name: "WidgetViews", targets: ["WidgetViews"])],
  targets: [
    .target(name: "WidgetViews", path: "Sources/WidgetViews"),
    .testTarget(name: "WidgetPicturesTests", dependencies: ["WidgetViews"], path: "Tests/WidgetPicturesTests"),
  ]
)
