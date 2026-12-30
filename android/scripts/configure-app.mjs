// Developer 5: app icon and splash screen. Safe to run more than once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = path.join(root, 'android/app/src/main/res');

// The template's splash images would clash with drawable/splash.xml.
for (const dir of fs.readdirSync(res)) {
  if (dir.startsWith('drawable')) fs.rmSync(path.join(res, dir, 'splash.png'), { force: true });
}
fs.cpSync(path.join(root, 'resources/res'), res, { recursive: true });

const stylesFile = path.join(res, 'values/styles.xml');
const styles = fs.readFileSync(stylesFile, 'utf8');
const launch = /(<style name="AppTheme\.NoActionBarLaunch"[^>]*>)[\s\S]*?(<\/style>)/;
if (!launch.test(styles)) throw new Error('No launch theme in values/styles.xml');
const items = [
  ['android:background', '@drawable/splash'],
  ['windowSplashScreenBackground', '@color/ic_launcher_background'],
  ['windowSplashScreenAnimatedIcon', '@drawable/av_logo'],
]
  .map(([name, value]) => `        <item name="${name}">${value}</item>`)
  .join('\n');
fs.writeFileSync(stylesFile, styles.replace(launch, `$1\n${items}\n    $2`));
console.log('App icon and splash screen applied.');
