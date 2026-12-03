/*
 * Renders site/video/scene.html frame-by-frame into site/assets/tpanel-film.mp4 (silent, 1080p30).
 *
 * Needs: playwright-core (npm i playwright-core), a Chromium build, and an ffmpeg binary.
 *   CHROME=path/to/chrome.exe FFMPEG=path/to/ffmpeg.exe node site/video/render.cjs [--preview]
 * PW_CORE can point at a playwright-core install that is not on the default resolve path.
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium } = require(process.env.PW_CORE || 'playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'tpanel-film.mp4');
const POSTER = path.join(ROOT, 'assets', 'tpanel-film-poster.jpg');
const preview = process.argv.includes('--preview');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb', '--hide-scrollbars'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto('file:///' + path.join(__dirname, 'scene.html').replace(/\\/g, '/'));
  await page.evaluate(() => window.__ready);
  const [dur, fps] = await page.evaluate(() => [window.__DURATION, window.__FPS]);

  if (preview) {
    // Contact sheet of key moments for a quick check.
    const dir = process.env.PREVIEW_DIR || path.join(__dirname, 'preview');
    fs.mkdirSync(dir, { recursive: true });
    for (const t of [1.2, 2.9, 3.6, 5.6, 9.6, 11.8, 14.8, 16.4, 17.5, 18.9, 19.6, 22.4, 26.5]) {
      await page.evaluate((x) => window.renderAt(x), t);
      await page.screenshot({ path: path.join(dir, `t${String(t).replace('.', '_')}.jpg`), type: 'jpeg', quality: 80 });
    }
    await browser.close();
    console.log('preview frames ->', dir);
    return;
  }

  const ff = spawn(process.env.FFMPEG || 'ffmpeg', [
    '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-an', '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-movflags', '+faststart', OUT
  ], { stdio: ['pipe', 'ignore', 'inherit'] });

  const total = Math.round(dur * fps);
  for (let f = 0; f < total; f++) {
    await page.evaluate((x) => window.renderAt(x), f / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % 60 === 0) console.log(`frame ${f}/${total}`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));

  // VP9 WebM for browsers without H.264.
  await new Promise((r) => spawn(process.env.FFMPEG || 'ffmpeg', [
    '-y', '-loglevel', 'error', '-i', OUT, '-an', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32',
    '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', OUT.replace(/\.mp4$/, '.webm')
  ], { stdio: 'inherit' }).on('close', r));

  await page.evaluate(() => window.renderAt(26.4));
  await page.screenshot({ path: POSTER, type: 'jpeg', quality: 88 });
  await browser.close();
  console.log('done ->', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
