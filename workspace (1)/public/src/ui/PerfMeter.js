// Add ?perf to the address to record FPS per graphics preset. Press P to copy the table.
export function startPerfMeter(getPreset) {
  const samples = {};
  const box = document.createElement('pre');
  box.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:60;margin:0;padding:6px;background:#000b;color:#7f7;font:12px monospace';
  document.body.append(box);
  let last = performance.now();
  let shown = last;

  const report = () =>
    Object.entries(samples)
      .map(([preset, list]) => {
        const sorted = [...list].sort((a, b) => a - b);
        const mean = list.reduce((sum, ms) => sum + ms, 0) / list.length;
        const slow = sorted[Math.floor(sorted.length * 0.99)];
        return `${preset.padEnd(7)} avg ${(1000 / mean).toFixed(0)} fps  1% low ${(1000 / slow).toFixed(0)} fps`;
      })
      .join('\n');

  const frame = (now) => {
    const ms = now - last;
    last = now;
    // Gaps over 250 ms are tab switches or loading, not rendering.
    if (window.__game?.race && !window.__game.race.paused && ms > 0 && ms < 250) {
      const list = (samples[getPreset()] ||= []);
      list.push(ms);
      if (list.length > 3600) list.shift();
    }
    if (now - shown > 500) {
      shown = now;
      box.textContent = report() || 'Start a race to record';
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP') navigator.clipboard?.writeText(report());
  });
}
