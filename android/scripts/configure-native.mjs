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

// Developer 5's extra native settings (icon, splash, permissions) go in configure-app.mjs.
const extra = path.join(root, 'scripts/configure-app.mjs');
if (fs.existsSync(extra)) await import(pathToFileURL(extra).href);
