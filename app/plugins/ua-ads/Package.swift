// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "UaAds",
    platforms: [.iOS(.v15)],
    products: [.library(name: "UaAds", targets: ["UaAdsPlugin"])],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", from: "8.0.0"),
        .package(url: "https://github.com/AppLovin/AppLovin-MAX-Swift-Package.git", exact: "13.7.1"),
        // The adapter pins the Google Mobile Ads version it was tested with, so both must move together.
        .package(url: "https://github.com/AppLovin/AppLovin-MAX-Swift-Package-Google.git", exact: "13130000.0.0"),
        .package(url: "https://github.com/googleads/swift-package-manager-google-mobile-ads.git", exact: "13.13.0"),
        .package(url: "https://github.com/googleads/swift-package-manager-google-user-messaging-platform.git", from: "3.0.0")
    ],
    targets: [
        .target(
            name: "UaAdsPlugin",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "Cordova", package: "capacitor-swift-pm"),
                .product(name: "AppLovinSDK", package: "AppLovin-MAX-Swift-Package"),
                .product(name: "AppLovinMediationGoogleAdapter", package: "AppLovin-MAX-Swift-Package-Google"),
                .product(name: "GoogleMobileAds", package: "swift-package-manager-google-mobile-ads"),
                .product(name: "GoogleUserMessagingPlatform", package: "swift-package-manager-google-user-messaging-platform")
            ],
            path: "ios/Sources/UaAdsPlugin")
    ]
)
