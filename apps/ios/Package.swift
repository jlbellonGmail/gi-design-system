// swift-tools-version:5.9
// iOS adapter of the GI tokens: a SwiftUI binding over the GENERATED Swift sources. Sources/GiTokens is filled
// from packages/tokens/dist/native/ios by `node scripts/native/ios-prepare.mjs` (never edited, not versioned).
// Validation needs macOS with Xcode (iOS SDK): `swift test` for the mapping, an iOS simulator for SwiftUI.
// Without an authorized Mac it stays BLOCKED (docs/ROADMAP.md, E5).
import PackageDescription

let package = Package(
    name: "GiSwiftUI",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "GiSwiftUI", targets: ["GiSwiftUI"])],
    targets: [
        .target(name: "GiTokens", path: "Sources/GiTokens"),
        .target(name: "GiSwiftUI", dependencies: ["GiTokens"], path: "Sources/GiSwiftUI"),
        .testTarget(name: "GiSwiftUITests", dependencies: ["GiSwiftUI", "GiTokens"], path: "Tests/GiSwiftUITests"),
    ]
)
