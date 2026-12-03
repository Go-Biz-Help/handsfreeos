// What the phone app's fingerprint counts beyond Expo's own list. The fingerprint is the app's `runtimeVersion`, and a
// release builds for the stores only when it changes; otherwise it sends an over-the-air update, which never reaches
// native code (apps/mobile/store/release-checklist.md).
//
// The keyboard's and the widgets' Swift lives in `targets/`, which `@bacons/apple-targets` turns into Xcode targets at
// prebuild. Expo's fingerprint reads only each target's `expo-target.config.js` there, so a change to the Swift alone
// kept the same fingerprint, went out as an update, and never reached an iPhone. Counting the whole folder makes such
// a change a new build, as it has to be.

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  extraSources: [
    {
      type: 'dir',
      filePath: 'targets',
      reasons: ['The iPhone keyboard’s and widgets’ own code, built into the app'],
    },
  ],
};
