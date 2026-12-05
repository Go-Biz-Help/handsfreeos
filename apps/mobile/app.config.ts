import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withAppDelegate,
  withDangerousMod,
  withFinalizedMod,
  type ConfigPlugin,
} from 'expo/config-plugins';

/**
 * Test builds for the Maestro flows (EXPO_PUBLIC_E2E=1) are release builds that talk to Supabase and the API on the
 * computer running the emulator, over plain http (10.0.2.2). Android refuses plain http in release builds unless the
 * app allows it, so only those builds do. Everything else comes from app.json.
 */
const withPlainHttpForTests: ConfigPlugin = (config) =>
  withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) application.$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });

/** Every folder an Android app keeps things in, device-protected storage included. */
const DOMAINS = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
];
const excludes = (indent: string) =>
  DOMAINS.map((domain) => `${indent}<exclude domain="${domain}" path="." />`).join('\n');

/**
 * Nothing of HandsFreeOS goes into Android backups or to a new phone: the encrypted copy of each business and the photos
 * waiting to upload stay on this phone, and so does SecureStore's data, whose keys never leave the phone's Keystore
 * anyway. Backups are off (app.json's `allowBackup`), which covers cloud backups; on Android 12 and later a transfer
 * from phone to phone still runs unless the data extraction rules leave everything out, so they do, and the older
 * backup rules say the same for Android 11 and earlier. iOS keeps its copies folder out of backups itself
 * (modules/hfos-backup).
 */
const withNoBackups: ConfigPlugin = (config) => {
  const withRules = withDangerousMod(config, [
    'android',
    async (mod) => {
      const folder = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, 'hfos_backup_rules.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<!-- HandsFreeOS keeps nothing in backups (app.config.ts). -->\n<full-backup-content>\n${excludes('  ')}\n</full-backup-content>\n`,
      );
      writeFileSync(
        join(folder, 'hfos_data_extraction_rules.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<!-- HandsFreeOS keeps nothing in backups or phone-to-phone transfers (app.config.ts). -->\n<data-extraction-rules>\n  <cloud-backup>\n${excludes('    ')}\n  </cloud-backup>\n  <device-transfer>\n${excludes('    ')}\n  </device-transfer>\n</data-extraction-rules>\n`,
      );
      return mod;
    },
  ]);
  return withAndroidManifest(withRules, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:allowBackup'] = 'false';
      application.$['android:fullBackupContent'] = '@xml/hfos_backup_rules';
      application.$['android:dataExtractionRules'] = '@xml/hfos_data_extraction_rules';
    }
    return mod;
  });
};

/**
 * Every Android permission the finished app asks for has to be one it uses. Expo's template and the libraries under it
 * ask for eleven more than that, so each one is turned off here with the reason beside it, and `expo prebuild` writes
 * `tools:node="remove"` for it, which the manifest merger honours whatever a library says (step 18).
 *
 * The two storage permissions are turned off in app.json instead (`android.blockedPermissions`, step 10). Everything
 * the app really does ask for, on both platforms, is listed in apps/mobile/store/permissions.md with what asks for it.
 */
const BLOCKED_PERMISSIONS = [
  // Expo's Android template asks for this so a debug build can draw React Native's dev menu over other apps. A store
  // build has no dev menu, and "display over other apps" is a permission Play makes you justify.
  'android.permission.SYSTEM_ALERT_WINDOW',

  // expo-network asks for this for `getIpAddressAsync`, which reads the Wi-Fi address. The app only ever asks whether
  // there is signal (`src/lib/network.ts`: `getNetworkStateAsync`, `addNetworkStateListener`), which needs
  // ACCESS_NETWORK_STATE alone.
  'android.permission.ACCESS_WIFI_STATE',

  // expo-application (which comes in under expo-notifications) bundles Play's install-referrer library, for finding
  // out which ad installed the app. Nothing here asks.
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',

  // expo-notifications bundles ShortcutBadger, which puts a count on the launcher icon and needs one permission per
  // phone maker to do it. Nothing sets a badge — not the app, not the worker's push payloads — so all of them go.
  // If a count on the icon is ever wanted, this list is what to put back.
  'android.permission.READ_APP_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.android.launcher.permission.INSTALL_SHORTCUT',
  'com.android.launcher.permission.READ_SETTINGS',
  'com.android.launcher.permission.UNINSTALL_SHORTCUT',
  'com.android.launcher.permission.WRITE_SETTINGS',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
];

const withOnlyThePermissionsWeUse: ConfigPlugin = (config) =>
  AndroidConfig.Permissions.withBlockedPermissions(config, BLOCKED_PERMISSIONS);

/**
 * LiveKit's WebRTC library brings a foreground service for sharing the phone's screen in a call. The app's video calls
 * share no screen from a phone (docs/video-calls.md, "Not yet"), so the service is taken out of the merged manifest,
 * and with it a foreground service type Play would ask about.
 */
const SCREEN_SHARE_SERVICE = 'com.oney.WebRTCModule.MediaProjectionService';
const withNoScreenShareService: ConfigPlugin = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const application = manifest.application?.[0];
    if (application) {
      const services = (application.service ?? []).filter(
        (s) => s.$['android:name'] !== SCREEN_SHARE_SERVICE,
      );
      application.service = [
        ...services,
        { $: { 'android:name': SCREEN_SHARE_SERVICE, 'tools:node': 'remove' } },
      ] as typeof application.service;
    }
    return mod;
  });

/**
 * Customer calls (30 Nov 2026). Twilio's calling kit and expo-notifications each bring a Firebase receiver, and Android
 * hands every push to just one: the kit's would swallow the app's notifications, and Expo's would drop calls. Both are
 * taken out here; the app's own receiver (modules/hfos-phone, HfosMessagingService) gives each push to the right one.
 */
const FIREBASE_RECEIVERS = [
  'expo.modules.notifications.service.ExpoFirebaseMessagingService',
  'com.twiliovoicereactnative.VoiceFirebaseMessagingService',
];
const withOneFirebaseReceiver: ConfigPlugin = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const application = manifest.application?.[0];
    if (application) {
      const services = (application.service ?? []).filter(
        (s) => !FIREBASE_RECEIVERS.includes(s.$['android:name']),
      );
      application.service = [
        ...services,
        ...FIREBASE_RECEIVERS.map((name) => ({
          $: { 'android:name': name, 'tools:node': 'remove' },
        })),
      ] as typeof application.service;
    }
    return mod;
  });

/**
 * Two copies of the same audio library (30 Nov 2026): Twilio's calling kit brings com.twilio:audioswitch, and LiveKit's
 * video calls bring their own copy of it with the same classes (com.github.davidliu:audioswitch), so the Android build
 * refuses both. The app keeps LiveKit's: it has everything the calling kit uses (checked against both, 1.2.2 and
 * LiveKit's), plus what LiveKit needs on top.
 */
const AUDIOSWITCH_ONCE = `
// Added by app.config.ts (withOneAudioSwitch): LiveKit's copy of audioswitch serves the calling kit too.
configurations.all {
    exclude group: 'com.twilio', module: 'audioswitch'
}
`;
const withOneAudioSwitch: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('withOneAudioSwitch'))
      mod.modResults.contents += AUDIOSWITCH_ONCE;
    return mod;
  });

/**
 * Firebase's settings for the Android app (google-services.json, which isn't secret): Android phones get pushes, and
 * calls, only from a build that has them. Until the file is added (docs/operations.md, "Firebase for Android") a build
 * still works, without either.
 */
const GOOGLE_SERVICES = './google-services.json';

/**
 * The iPhone extensions (apps/mobile/targets: the keyboard and the widgets) get `PODS_ROOT` of their own, so they link
 * on EAS. EAS's Macs set USE_CCACHE=1, so `pod install` points the compiler and the linker of every target in the
 * project at `$(REACT_NATIVE_PATH)/scripts/xcode/ccache-clang.sh`, and REACT_NATIVE_PATH is `${PODS_ROOT}/../../..`.
 * Only targets that use CocoaPods have PODS_ROOT, and the extensions don't, so for them the path began at `/..` and
 * the first 1.0.1 build failed at the widgets' link step with "unable to spawn process … ccache-clang.sh". This is
 * the folder CocoaPods gives the app (`${SRCROOT}/Pods`), so ccache stays on for every target.
 *
 * It runs as the last change prebuild makes, because @bacons/apple-targets adds the extension targets in a change of
 * its own that comes after Expo's usual Xcode one. `.github/workflows/ios-targets.yml` builds the extensions the way
 * EAS does (pods installed, ccache on), so a pull request finds this kind of thing before a store build does.
 */
const APP_EXTENSION = '"com.apple.product-type.app-extension"';
const withPodsRootForExtensions: ConfigPlugin = (config) =>
  withFinalizedMod(config, [
    'ios',
    async (mod) => {
      const { Target, XcodeUtils } = IOSConfig;
      const project = XcodeUtils.getPbxproj(mod.modRequest.projectRoot);
      for (const [, target] of Target.getNativeTargets(project)) {
        if (target.productType !== APP_EXTENSION) continue;
        for (const [, configuration] of XcodeUtils.getBuildConfigurationsForListId(
          project,
          target.buildConfigurationList,
        )) {
          configuration.buildSettings.PODS_ROOT = '"${SRCROOT}/Pods"';
        }
      }
      writeFileSync(project.filepath, project.writeSync());
      return mod;
    },
  ]);

/**
 * The iPhone app starts the UIKit scene way (`ios.enableSceneSupport` in app.json's expo-build-properties), which iOS 27
 * requires of any app built with Xcode 27: without it the app closed half a second after opening (TestFlight 1.0.3 (64),
 * 5 December 2026). Expo then starts React Native when the app's scene connects, and nothing else does.
 *
 * iOS can start the app with no scene at all: a customer's call waking a closed app (PushKit), the phone's place during
 * a check-in, a background fetch. Then no JavaScript would run, so the call would never reach the phone's call screen
 * and iOS would end the app, and after a few of those stop sending it calls. Expo hasn't fixed this yet
 * (https://github.com/expo/expo/issues/52878). So the AppDelegate gets `SceneLessLaunch`: when no scene has connected a
 * second after launch, it starts React Native with no screen, from the JavaScript expo-updates picks, as the app did
 * before scenes. A scene that connects later shows its screen on the same running app. If a scene connects while
 * expo-updates is still loading, expo-updates' own handler is waiting for the same news, so it's passed on.
 */
const SCENE_LESS_IMPORTS = 'internal import EXUpdates\ninternal import ExpoModulesCore\n';
const SCENE_LESS_START = '    SceneLessLaunch.shared.watch()\n';
const SUPER_LAUNCH =
  '    return super.application(application, didFinishLaunchingWithOptions: launchOptions)';
const SCENE_LESS_CLASS = `
// HandsFreeOS: starts React Native when iOS starts the app with no scene (apps/mobile/app.config.ts).
@MainActor
final class SceneLessLaunch: NSObject, AppControllerDelegate {
  static let shared = SceneLessLaunch()

  private var sceneConnected = false
  private var started = false

  func watch() {
    guard Bundle.main.object(forInfoDictionaryKey: "UIApplicationSceneManifest") != nil else {
      return
    }
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(sceneWillConnect(_:)),
      name: UIScene.willConnectNotification,
      object: nil
    )
    perform(#selector(startIfNoScene), with: nil, afterDelay: 1.0)
  }

  @objc private func sceneWillConnect(_ notification: Notification) {
    sceneConnected = true
  }

  @objc private func startIfNoScene() {
    guard !started, !sceneConnected, UIApplication.shared.connectedScenes.isEmpty,
      let factory = (UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider)?.reactNativeFactory
    else {
      return
    }
    started = true
    AppController.initializeWithoutStarting()
    let controller = AppController.sharedInstance
    guard controller.isActiveController, !controller.isStarted else {
      startHost(factory, bundleURL: controller.launchAssetUrl())
      return
    }
    controller.delegate = self
    controller.start()
  }

  nonisolated func appController(_ appController: AppControllerInterface, didStartWithSuccess success: Bool) {
    MainActor.assumeIsolated {
      updatesStarted(appController, success: success)
    }
  }

  private func updatesStarted(_ appController: AppControllerInterface, success: Bool) {
    if sceneConnected {
      for handler in ExpoAppDelegateSubscriberRepository.reactDelegateHandlers {
        (handler as? AppControllerDelegate)?.appController(appController, didStartWithSuccess: success)
      }
      return
    }
    guard let factory = (UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider)?.reactNativeFactory else {
      return
    }
    startHost(factory, bundleURL: appController.launchAssetUrl())
  }

  private func startHost(_ factory: RCTReactNativeFactory, bundleURL: URL?) {
    let rootViewFactory = factory.rootViewFactory
    let configuration = rootViewFactory.value(forKey: "_configuration") as? RCTRootViewFactoryConfiguration
    if let bundleURL {
      configuration?.bundleURLBlock = { bundleURL }
    }
    rootViewFactory.initializeReactHost(
      withLaunchOptions: nil,
      bundleConfiguration: ExpoBundleConfiguration.configuration(
        bundleURL: bundleURL ?? configuration?.bundleURLBlock()
      ),
      devMenuConfiguration: factory.devMenuConfiguration ?? RCTDevMenuConfiguration.default()
    )
  }
}
`;
const withSceneLessLaunch: ConfigPlugin = (config) =>
  withAppDelegate(config, (mod) => {
    let contents = mod.modResults.contents;
    if (mod.modResults.language !== 'swift' || contents.includes('SceneLessLaunch')) return mod;
    if (!contents.includes('import React\n') || !contents.includes(SUPER_LAUNCH)) {
      throw new Error(
        'app.config.ts (withSceneLessLaunch) no longer recognises the AppDelegate Expo writes. Look at what changed in ' +
          'the new template and put SceneLessLaunch back where it belongs.',
      );
    }
    contents = contents
      .replace('import React\n', `import React\n${SCENE_LESS_IMPORTS}`)
      .replace(SUPER_LAUNCH, `${SCENE_LESS_START}${SUPER_LAUNCH}`);
    mod.modResults.contents = `${contents.trimEnd()}\n${SCENE_LESS_CLASS}`;
    return mod;
  });

export default ({ config }: ConfigContext): ExpoConfig => {
  const expo = config as ExpoConfig;
  if (existsSync(join(__dirname, GOOGLE_SERVICES)))
    expo.android = { ...expo.android, googleServicesFile: GOOGLE_SERVICES };
  const base = withPodsRootForExtensions(
    withSceneLessLaunch(
      withOneAudioSwitch(
        withOneFirebaseReceiver(
          withNoScreenShareService(withOnlyThePermissionsWeUse(withNoBackups(expo))),
        ),
      ),
    ),
  );
  return process.env.EXPO_PUBLIC_E2E === '1' ? withPlainHttpForTests(base) : base;
};
