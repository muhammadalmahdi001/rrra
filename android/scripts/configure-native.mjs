// Applies native settings to the generated Android project. Safe to run more than once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const main = path.join(root, 'android/app/src/main');

const manifestFile = path.join(main, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestFile, 'utf8');
if (!manifest.includes('android:screenOrientation')) {
  if (!manifest.includes('<activity')) throw new Error('No <activity> in AndroidManifest.xml');
  manifest = manifest.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"');
  fs.writeFileSync(manifestFile, manifest);
}

const activity = path.join(main, 'java/com/apexvelocity/game/MainActivity.java');
if (!fs.existsSync(activity)) throw new Error(`Missing ${activity}: was appId changed?`);
fs.writeFileSync(activity, `package com.apexvelocity.game;

import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Draw into the camera notch area instead of leaving a black bar.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attrs = getWindow().getAttributes();
            attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attrs);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`);
console.log('Native project configured: landscape, full screen, screen stays on.');

// A release build can set VERSION_CODE so that each APK installs over the last one.
const versionCode = Number(process.env.VERSION_CODE);
if (Number.isInteger(versionCode) && versionCode > 0) {
  const gradleFile = path.join(root, 'android/app/build.gradle');
  const gradle = fs.readFileSync(gradleFile, 'utf8');
  if (!/versionCode \d+/.test(gradle)) throw new Error('No versionCode in app/build.gradle');
  fs.writeFileSync(gradleFile, gradle.replace(/versionCode \d+/, `versionCode ${versionCode}`));
}

// Developer 5's extra native settings (icon, splash, permissions) go in configure-app.mjs.
const extra = path.join(root, 'scripts/configure-app.mjs');
if (fs.existsSync(extra)) await import(pathToFileURL(extra).href);
