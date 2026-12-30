# Apex Velocity for Android

The racing game as an app that plays offline, including in airplane mode.

## Install it

1. On your phone, open
   <https://github.com/muhammadalmahdi001/rrra/releases/latest/download/apex-velocity.apk>
   (this works once the first release has been published, see "Set up releases" below).
2. Open the downloaded file.
3. If Android asks, allow your browser to install unknown apps, then tap **Install**.
4. Open **Apex Velocity** and hold the phone sideways.

To update, download the newest file the same way and install it over the old app. Your progress stays.

**Uninstalling the app deletes your progress.**

If you installed a test (debug) build earlier, you have to uninstall it once before installing a
release, because the two are signed differently. That removes the test build's progress.

## Set up releases (owner, once)

Android only updates an app if the new file is signed with the same key as the old one.

**1. Create the key.** On a computer with Java installed, run this and choose a strong password:

```
keytool -genkeypair -v -keystore apex-velocity.jks -alias apex -keyalg RSA -keysize 4096 -validity 10000
```

**2. Back it up** in two safe places (for example a password manager and a USB stick), together
with the password. If you lose the key or the password, nobody can recover it: you would have to
publish with a new key, and every player would have to uninstall and lose their progress.
Never add the `.jks` file to this repository.

**3. Turn the key into text:**

- Linux: `base64 -w0 apex-velocity.jks > key.txt`
- macOS: `base64 -i apex-velocity.jks -o key.txt`
- Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\apex-velocity.jks")) | Set-Content key.txt`

**4. Add four secrets** on GitHub under *Settings → Secrets and variables → Actions → New repository
secret*:

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | everything in `key.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | your password |
| `ANDROID_KEY_ALIAS` | `apex` |
| `ANDROID_KEY_PASSWORD` | your password again |

Then delete `key.txt`.

**5. Publish.** Go to *Actions → Android APK → Run workflow* and run it on `main`. After that, every
change to the game or the app on `main` publishes a new release by itself.

## For developers

Needs Node 24, JDK 21 and the Android SDK. In `android/`:

```
npm install
npm run www          # builds android/www (needs internet for the car model)
npm run test:storage
cd tests && npm ci && npx playwright install chromium && npm test && cd ..
npm run add
cd android && ./gradlew assembleDebug
```

`npm test` serves `android/www` with the internet blocked, finishes races, buys a car, reloads and
checks that the progress is still there. The game's own AI does the driving, so the test does not
check the touch controls. It runs in desktop Chromium, not on a phone.

On every pull request, GitHub builds the app, runs the tests and rehearses signing with a throwaway
key. A pull request from an `android/*` branch fails if it changes anything in `workspace (1)/`.

The version code is the workflow's run number. If the workflow is ever replaced by a new one, add an
offset so the number does not go backwards.
