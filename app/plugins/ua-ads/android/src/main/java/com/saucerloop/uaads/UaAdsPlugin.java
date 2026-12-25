package com.saucerloop.uaads;

import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.preference.PreferenceManager;
import android.util.Log;
import com.applovin.mediation.MaxAd;
import com.applovin.mediation.MaxAdListener;
import com.applovin.mediation.MaxError;
import com.applovin.mediation.MaxReward;
import com.applovin.mediation.MaxRewardedAdListener;
import com.applovin.mediation.ads.MaxInterstitialAd;
import com.applovin.mediation.ads.MaxRewardedAd;
import com.applovin.sdk.AppLovinMediationProvider;
import com.applovin.sdk.AppLovinSdk;
import com.applovin.sdk.AppLovinSdkConfiguration.ConsentFlowUserGeography;
import com.applovin.sdk.AppLovinSdkInitializationConfiguration;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdValue;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.ResponseInfo;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentDebugSettings;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

/**
 * Consent first, then ads. Two ways to run:
 *  - "admob": Google AdMob alone. Google's consent form (UMP) is shown by this class.
 *  - "max":   AppLovin MAX with AdMob bidding inside it. MAX shows the same Google form itself.
 * Ads are always loaded ahead of time; a failed load is retried after 2, 4, 8 ... 64 seconds.
 */
@CapacitorPlugin(name = "UaAds")
public class UaAdsPlugin extends Plugin {

    private static final String TAG = "UaAds", INTER = "interstitial", REWARDED = "rewarded";
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean useMax;
    private boolean started;
    private boolean initializing;
    private String interId = "";
    private String rewardId = "";

    private InterstitialAd gInter;
    private RewardedAd gReward;
    private MaxInterstitialAd mInter;
    private MaxRewardedAd mReward;
    private int interFails;
    private int rewardFails;

    // The one ad on screen right now and the JS call waiting for it.
    private PluginCall showing;
    private String showingPlacement = "";
    private boolean earned;

    // ---------- start ----------
    @PluginMethod
    public void initialize(PluginCall call) {
        if (started || initializing) { call.reject("Already initialized"); return; }
        initializing = true;
        useMax = "max".equals(call.getString("provider"));
        interId = call.getString("interstitialId", "");
        rewardId = call.getString("rewardedId", "");
        main.post(() -> { if (useMax) startMax(call); else startAdMob(call); });
    }

    private void startMax(PluginCall call) {
        AppLovinSdk sdk = AppLovinSdk.getInstance(getContext());
        var flow = sdk.getSettings().getTermsAndPrivacyPolicyFlowSettings();
        flow.setEnabled(true);
        flow.setPrivacyPolicyUri(Uri.parse(call.getString("privacyUrl", "")));
        flow.setTermsOfServiceUri(Uri.parse(call.getString("termsUrl", "")));
        if ("eea".equals(call.getString("debugGeography"))) flow.setDebugUserGeography(ConsentFlowUserGeography.GDPR);
        var config = AppLovinSdkInitializationConfiguration.builder(call.getString("sdkKey", "")).setMediationProvider(AppLovinMediationProvider.MAX).build();
        sdk.initialize(config, res -> main.post(() -> {
            finishInit(call, res.getConsentFlowUserGeography() == ConsentFlowUserGeography.GDPR, true);
        }));
    }

    private void startAdMob(PluginCall call) {
        ConsentInformation info = UserMessagingPlatform.getConsentInformation(getContext());
        ConsentRequestParameters.Builder params = new ConsentRequestParameters.Builder();
        if ("eea".equals(call.getString("debugGeography"))) {
            params.setConsentDebugSettings(new ConsentDebugSettings.Builder(getContext())
                .setDebugGeography(ConsentDebugSettings.DebugGeography.DEBUG_GEOGRAPHY_EEA).setForceTesting(true).build());
        }
        Runnable done = () -> {
            boolean gdpr = info.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
            if (!info.canRequestAds()) { finishInit(call, gdpr, false); return; }
            new Thread(() -> MobileAds.initialize(getContext(), status -> main.post(() -> finishInit(call, gdpr, true)))).start();
        };
        info.requestConsentInfoUpdate(getActivity(), params.build(),
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(getActivity(), err -> {
                if (err != null) Log.w(TAG, "Consent form: " + err.getMessage());
                done.run();
            }),
            err -> { Log.w(TAG, "Consent info: " + err.getMessage()); done.run(); });
    }

    private void finishInit(PluginCall call, boolean gdpr, boolean canRequestAds) {
        initializing = false;
        started = canRequestAds;
        if (canRequestAds) { loadInterstitial(); loadRewarded(); }
        JSObject r = new JSObject();
        r.put("gdpr", gdpr);
        r.put("canRequestAds", canRequestAds);
        r.put("allowed", mayMeasure());
        r.put("att", "not_applicable");
        call.resolve(r);
    }

    /** In a consent region, analytics needs TCF purpose 1 (store/access information on the device). Elsewhere it is allowed. */
    private boolean mayMeasure() {
        var prefs = PreferenceManager.getDefaultSharedPreferences(getContext());
        int applies;
        try { applies = prefs.getInt("IABTCF_gdprApplies", 0); } catch (ClassCastException e) { applies = 1; }
        return applies != 1 || prefs.getString("IABTCF_PurposeConsents", "").startsWith("1");
    }

    // ---------- load ----------
    private void retry(int fails, Runnable load) { main.postDelayed(load, 1000L * (1L << Math.min(6, fails))); }

    private void loadInterstitial() {
        if (interId.isEmpty()) return;
        if (useMax) {
            if (mInter == null) { mInter = new MaxInterstitialAd(interId); mInter.setListener(new MaxEvents(INTER)); mInter.setRevenueListener(ad -> maxRevenue(ad, INTER)); }
            mInter.loadAd();
            return;
        }
        InterstitialAd.load(getContext(), interId, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override public void onAdLoaded(InterstitialAd ad) { gInter = ad; interFails = 0; }
            @Override public void onAdFailedToLoad(LoadAdError e) { Log.w(TAG, "Interstitial: " + e.getMessage()); gInter = null; retry(++interFails, UaAdsPlugin.this::loadInterstitial); }
        });
    }

    private void loadRewarded() {
        if (rewardId.isEmpty()) return;
        if (useMax) {
            if (mReward == null) { mReward = MaxRewardedAd.getInstance(rewardId); mReward.setListener(new MaxRewardEvents()); mReward.setRevenueListener(ad -> maxRevenue(ad, REWARDED)); }
            mReward.loadAd();
            return;
        }
        RewardedAd.load(getContext(), rewardId, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(RewardedAd ad) { gReward = ad; rewardFails = 0; }
            @Override public void onAdFailedToLoad(LoadAdError e) { Log.w(TAG, "Rewarded: " + e.getMessage()); gReward = null; retry(++rewardFails, UaAdsPlugin.this::loadRewarded); }
        });
    }

    // ---------- show ----------
    @PluginMethod
    public void showInterstitial(PluginCall call) { main.post(() -> show(call, INTER)); }

    @PluginMethod
    public void showRewarded(PluginCall call) { main.post(() -> show(call, REWARDED)); }

    private void show(PluginCall call, String kind) {
        boolean inter = INTER.equals(kind);
        boolean ready = useMax ? (inter ? mInter != null && mInter.isReady() : mReward != null && mReward.isReady()) : (inter ? gInter != null : gReward != null);
        if (!started || showing != null || !ready) { resolve(call, false, false); return; }
        showing = call; earned = false; showingPlacement = call.getString("placement", "");
        Activity a = getActivity();
        if (useMax) { if (inter) mInter.showAd(showingPlacement, a); else mReward.showAd(showingPlacement, a); return; }
        FullScreenContentCallback events = new FullScreenContentCallback() {
            @Override public void onAdDismissedFullScreenContent() { closed(kind, true); }
            @Override public void onAdFailedToShowFullScreenContent(AdError e) { Log.w(TAG, "Show: " + e.getMessage()); closed(kind, false); }
        };
        if (inter) {
            InterstitialAd ad = gInter; gInter = null;
            ad.setFullScreenContentCallback(events);
            ad.setOnPaidEventListener(v -> adMobRevenue(v, ad.getResponseInfo(), kind));
            ad.show(a);
        } else {
            RewardedAd ad = gReward; gReward = null;
            ad.setFullScreenContentCallback(events);
            ad.setOnPaidEventListener(v -> adMobRevenue(v, ad.getResponseInfo(), kind));
            ad.show(a, item -> earned = true);
        }
    }

    private void closed(String kind, boolean shown) {
        PluginCall call = showing; showing = null;
        if (call != null) resolve(call, shown, shown && earned);
        if (INTER.equals(kind)) loadInterstitial(); else loadRewarded();
    }

    private static void resolve(PluginCall call, boolean shown, boolean rewarded) {
        JSObject r = new JSObject(); r.put("shown", shown); r.put("rewarded", rewarded); call.resolve(r);
    }

    // ---------- revenue ----------
    private void adMobRevenue(AdValue v, ResponseInfo info, String format) {
        var source = info == null ? null : info.getLoadedAdapterResponseInfo();
        revenue(v.getValueMicros() / 1e6, v.getCurrencyCode(), source == null ? "AdMob" : source.getAdSourceName(), format);
    }

    private void maxRevenue(MaxAd ad, String format) { if (ad.getRevenue() >= 0) revenue(ad.getRevenue(), "USD", ad.getNetworkName(), format); }

    private void revenue(double value, String currency, String network, String format) {
        JSObject r = new JSObject();
        r.put("value", value); r.put("currency", currency); r.put("network", network == null || network.isEmpty() ? "AdMob" : network); r.put("format", format); r.put("placement", showingPlacement);
        notifyListeners("adRevenue", r);
    }

    // ---------- MAX events ----------
    private class MaxEvents implements MaxAdListener {
        final String kind;
        MaxEvents(String kind) { this.kind = kind; }
        @Override public void onAdLoaded(MaxAd ad) { if (INTER.equals(kind)) interFails = 0; else rewardFails = 0; }
        @Override public void onAdLoadFailed(String id, MaxError e) {
            Log.w(TAG, kind + ": " + e.getMessage());
            if (INTER.equals(kind)) retry(++interFails, UaAdsPlugin.this::loadInterstitial); else retry(++rewardFails, UaAdsPlugin.this::loadRewarded);
        }
        @Override public void onAdDisplayFailed(MaxAd ad, MaxError e) { Log.w(TAG, "Show: " + e.getMessage()); closed(kind, false); }
        @Override public void onAdHidden(MaxAd ad) { closed(kind, true); }
        @Override public void onAdDisplayed(MaxAd ad) {}
        @Override public void onAdClicked(MaxAd ad) {}
    }

    private class MaxRewardEvents extends MaxEvents implements MaxRewardedAdListener {
        MaxRewardEvents() { super(REWARDED); }
        @Override public void onUserRewarded(MaxAd ad, MaxReward reward) { earned = true; }
    }

    // ---------- privacy choices, debugger ----------
    @PluginMethod
    public void showPrivacyOptions(PluginCall call) {
        main.post(() -> {
            if (useMax) AppLovinSdk.getInstance(getContext()).getCmpService().showCmpForExistingUser(getActivity(), err -> call.resolve());
            else UserMessagingPlatform.showPrivacyOptionsForm(getActivity(), err -> call.resolve());
        });
    }

    @PluginMethod
    public void showDebugger(PluginCall call) {
        main.post(() -> {
            if (useMax) AppLovinSdk.getInstance(getContext()).showMediationDebugger();
            else MobileAds.openAdInspector(getContext(), err -> {});
            call.resolve();
        });
    }
}
