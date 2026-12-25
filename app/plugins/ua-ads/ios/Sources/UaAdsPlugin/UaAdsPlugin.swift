import AppLovinSDK
import AppTrackingTransparency
import Capacitor
import Foundation
import GoogleMobileAds
import UIKit
import UserMessagingPlatform

/// Consent first, then ads. Two ways to run:
///  - "admob": Google AdMob alone. This class shows Google's consent form (UMP), then Apple's tracking prompt.
///  - "max":   AppLovin MAX with AdMob bidding inside it. MAX shows both screens itself.
/// Ads are always loaded ahead of time; a failed load is retried after 2, 4, 8 ... 64 seconds.
@objc(UaAdsPlugin)
public class UaAdsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "UaAdsPlugin"
    public let jsName = "UaAds"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "initialize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showInterstitial", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showRewarded", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showPrivacyOptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showDebugger", returnType: CAPPluginReturnPromise)
    ]

    enum Kind: String { case interstitial, rewarded }

    private var useMax = false, started = false, initializing = false
    private var interId = "", rewardId = ""
    private var gInter: InterstitialAd?, gReward: RewardedAd?
    private var mInter: MAInterstitialAd?, mReward: MARewardedAd?
    private var fails: [Kind: Int] = [:]
    // The one ad on screen right now and the JS call waiting for it.
    private var showing: CAPPluginCall?, showingKind = Kind.interstitial, showingPlacement = "", earned = false

    // MARK: start
    @objc func initialize(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !self.started, !self.initializing else { call.reject("Already initialized"); return }
            self.initializing = true
            self.useMax = call.getString("provider") == "max"
            self.interId = call.getString("interstitialId") ?? ""
            self.rewardId = call.getString("rewardedId") ?? ""
            if self.useMax { self.startMax(call) } else { self.startAdMob(call) }
        }
    }

    private func startMax(_ call: CAPPluginCall) {
        let flow = ALSdk.shared().settings.termsAndPrivacyPolicyFlowSettings
        flow.isEnabled = true
        flow.privacyPolicyURL = URL(string: call.getString("privacyUrl") ?? "")
        flow.termsOfServiceURL = URL(string: call.getString("termsUrl") ?? "")
        if call.getString("debugGeography") == "eea" { flow.debugUserGeography = .GDPR }
        let config = ALSdkInitializationConfiguration(sdkKey: call.getString("sdkKey") ?? "") { $0.mediationProvider = ALMediationProviderMAX }
        ALSdk.shared().initialize(with: config) { res in
            DispatchQueue.main.async { self.finishInit(call, gdpr: res.consentFlowUserGeography == .GDPR, canRequestAds: true) }
        }
    }

    private func startAdMob(_ call: CAPPluginCall) {
        let params = RequestParameters(), info = ConsentInformation.shared
        if call.getString("debugGeography") == "eea" {
            let debug = DebugSettings()
            debug.geography = .EEA
            params.debugSettings = debug
        }
        let done = {
            let gdpr = info.privacyOptionsRequirementStatus == .required
            // Apple's prompt comes after Google's form, whatever was answered there.
            ATTrackingManager.requestTrackingAuthorization { _ in
                DispatchQueue.main.async {
                    guard info.canRequestAds else { self.finishInit(call, gdpr: gdpr, canRequestAds: false); return }
                    MobileAds.shared.start { _ in
                        DispatchQueue.main.async { self.finishInit(call, gdpr: gdpr, canRequestAds: true) }
                    }
                }
            }
        }
        info.requestConsentInfoUpdate(with: params) { error in
            DispatchQueue.main.async {
                if let error { CAPLog.print("UaAds consent info:", error.localizedDescription); done(); return }
                ConsentForm.loadAndPresentIfRequired(from: self.bridge?.viewController) { error in
                    if let error { CAPLog.print("UaAds consent form:", error.localizedDescription) }
                    done()
                }
            }
        }
    }

    private func finishInit(_ call: CAPPluginCall, gdpr: Bool, canRequestAds: Bool) {
        initializing = false
        started = canRequestAds
        if canRequestAds { load(.interstitial); load(.rewarded) }
        let att = ["not_determined", "restricted", "denied", "authorized"]
        call.resolve(["gdpr": gdpr, "canRequestAds": canRequestAds, "allowed": mayMeasure(), "att": att[Int(ATTrackingManager.trackingAuthorizationStatus.rawValue)]])
    }

    /// In a consent region, analytics needs TCF purpose 1 (store/access information on the device). Elsewhere it is allowed.
    private func mayMeasure() -> Bool {
        let d = UserDefaults.standard
        return d.integer(forKey: "IABTCF_gdprApplies") != 1 || (d.string(forKey: "IABTCF_PurposeConsents") ?? "").hasPrefix("1")
    }

    // MARK: load
    private func load(_ kind: Kind) {
        let id = kind == .interstitial ? interId : rewardId
        guard !id.isEmpty else { return }
        if useMax {
            if kind == .interstitial {
                if mInter == nil { mInter = MAInterstitialAd(adUnitIdentifier: id); mInter?.delegate = self; mInter?.revenueDelegate = self }
                mInter?.load()
            } else {
                if mReward == nil { mReward = MARewardedAd.shared(withAdUnitIdentifier: id); mReward?.delegate = self; mReward?.revenueDelegate = self }
                mReward?.load()
            }
            return
        }
        if kind == .interstitial {
            InterstitialAd.load(with: id, request: Request()) { ad, error in
                DispatchQueue.main.async { self.gInter = ad; ad?.fullScreenContentDelegate = self; self.loaded(kind, error) }
            }
        } else {
            RewardedAd.load(with: id, request: Request()) { ad, error in
                DispatchQueue.main.async { self.gReward = ad; ad?.fullScreenContentDelegate = self; self.loaded(kind, error) }
            }
        }
    }

    private func loaded(_ kind: Kind, _ error: Error?) {
        guard let error else { fails[kind] = 0; return }
        CAPLog.print("UaAds", kind.rawValue, error.localizedDescription)
        let n = (fails[kind] ?? 0) + 1
        fails[kind] = n
        DispatchQueue.main.asyncAfter(deadline: .now() + pow(2, Double(min(6, n)))) { self.load(kind) }
    }

    // MARK: show
    @objc func showInterstitial(_ call: CAPPluginCall) { DispatchQueue.main.async { self.show(call, .interstitial) } }
    @objc func showRewarded(_ call: CAPPluginCall) { DispatchQueue.main.async { self.show(call, .rewarded) } }

    private func show(_ call: CAPPluginCall, _ kind: Kind) {
        let ready = useMax ? (kind == .interstitial ? mInter?.isReady == true : mReward?.isReady == true) : (kind == .interstitial ? gInter != nil : gReward != nil)
        guard started, showing == nil, ready else { call.resolve(["shown": false, "rewarded": false]); return }
        showing = call; showingKind = kind; earned = false; showingPlacement = call.getString("placement") ?? ""
        let root = bridge?.viewController
        if useMax {
            if kind == .interstitial { mInter?.show(forPlacement: showingPlacement) } else { mReward?.show(forPlacement: showingPlacement) }
        } else if kind == .interstitial, let ad = gInter {
            ad.paidEventHandler = { [weak self, weak ad] v in self?.adMobRevenue(v, ad?.responseInfo, kind) }
            ad.present(from: root)
        } else if let ad = gReward {
            ad.paidEventHandler = { [weak self, weak ad] v in self?.adMobRevenue(v, ad?.responseInfo, kind) }
            ad.present(from: root) { [weak self] in self?.earned = true }
        }
    }

    private func closed(shown: Bool) {
        let call = showing, kind = showingKind
        showing = nil
        if kind == .interstitial { gInter = nil } else { gReward = nil }
        call?.resolve(["shown": shown, "rewarded": shown && earned])
        load(kind)
    }

    // MARK: revenue
    private func adMobRevenue(_ v: AdValue, _ info: ResponseInfo?, _ kind: Kind) {
        revenue(v.value.doubleValue, v.currencyCode, info?.loadedAdNetworkResponseInfo?.adSourceName ?? "AdMob", kind)
    }

    private func revenue(_ value: Double, _ currency: String, _ network: String, _ kind: Kind) {
        notifyListeners("adRevenue", data: ["value": value, "currency": currency, "network": network.isEmpty ? "AdMob" : network, "format": kind.rawValue, "placement": showingPlacement])
    }

    // MARK: privacy choices, debugger
    @objc func showPrivacyOptions(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.useMax { ALSdk.shared().cmpService.showCMPForExistingUser { _ in call.resolve() } }
            else { ConsentForm.presentPrivacyOptionsForm(from: self.bridge?.viewController) { _ in call.resolve() } }
        }
    }

    @objc func showDebugger(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.useMax { ALSdk.shared().showMediationDebugger() }
            else if let vc = self.bridge?.viewController { MobileAds.shared.presentAdInspector(from: vc) { _ in } }
            call.resolve()
        }
    }
}

// MARK: AdMob events
extension UaAdsPlugin: FullScreenContentDelegate {
    public func adDidDismissFullScreenContent(_ ad: FullScreenPresentingAd) { closed(shown: true) }
    public func ad(_ ad: FullScreenPresentingAd, didFailToPresentFullScreenContentWithError error: Error) {
        CAPLog.print("UaAds show:", error.localizedDescription)
        closed(shown: false)
    }
}

// MARK: MAX events
extension UaAdsPlugin: MARewardedAdDelegate, MAAdRevenueDelegate {
    private func kind(_ id: String) -> Kind { id == interId ? .interstitial : .rewarded }
    public func didLoad(_ ad: MAAd) { fails[kind(ad.adUnitIdentifier)] = 0 }
    public func didFailToLoadAd(forAdUnitIdentifier id: String, withError error: MAError) {
        loaded(kind(id), NSError(domain: "MAX", code: error.code.rawValue, userInfo: [NSLocalizedDescriptionKey: error.message]))
    }
    public func didDisplay(_ ad: MAAd) {}
    public func didClick(_ ad: MAAd) {}
    public func didHide(_ ad: MAAd) { closed(shown: true) }
    public func didFail(toDisplay ad: MAAd, withError error: MAError) { closed(shown: false) }
    public func didRewardUser(for ad: MAAd, with reward: MAReward) { earned = true }
    public func didPayRevenue(for ad: MAAd) {
        if ad.revenue >= 0 { revenue(ad.revenue, "USD", ad.networkName, kind(ad.adUnitIdentifier)) }
    }
}
