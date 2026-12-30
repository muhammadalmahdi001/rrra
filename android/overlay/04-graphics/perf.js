// On-phone performance meter. In a menu or while paused, tap with three fingers to show or hide it.
const OFF_KEY = 'apex_graphics_tuning_off';
const RESULTS_KEY = 'apex_graphics_results';

export function tuningEnabled() {
  try { return localStorage.getItem(OFF_KEY) !== '1'; } catch { return true; }
}

export function createMeter({ tuned, getPipeline, getLevel }) {
  let panel = null;
  let text = null;
  let scene = null;
  let times = [];
  let shown = 0;
  let results = []; // kept across restarts, so runs with tuning on and off can be compared
  try { results = JSON.parse(localStorage.getItem(RESULTS_KEY)) || []; } catch { /* start empty */ }

  const summary = () => {
    if (times.length < 60) return null;
    const sorted = [...times].sort((a, b) => a - b);
    const total = times.reduce((sum, t) => sum + t, 0);
    return {
      fps: (times.length / total).toFixed(1),
      low: (1 / sorted[Math.floor(sorted.length * 0.99)]).toFixed(1), // 1% of frames are slower
    };
  };

  function finishRace() {
    const s = summary();
    if (s && scene?.label) {
      results.push(`${scene.label} tuning ${tuned ? 'on' : 'off'}: ${s.fps} fps, 1% low ${s.low}`);
      results = results.slice(-12);
      try { localStorage.setItem(RESULTS_KEY, JSON.stringify(results)); } catch { /* memory only */ }
    }
    times = [];
  }

  function toggle() {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement('div');
    panel.className = 'gfx-meter';
    text = document.createElement('pre');
    text.textContent = results.join('\n');
    const button = document.createElement('button');
    button.textContent = tuned ? 'Tuning is ON. Tap to measure without it' : 'Tuning is OFF. Tap to turn on';
    button.onclick = () => {
      finishRace();
      try { localStorage.setItem(OFF_KEY, tuned ? '1' : '0'); } catch { return; }
      location.reload();
    };
    panel.append(text, button);
    document.body.append(panel);
  }

  // Only in menus or while paused: steering, throttle and nitro together are three fingers too.
  addEventListener('touchstart', (e) => {
    const race = window.__game?.race;
    if (e.touches.length === 3 && (!race || race.paused)) toggle();
  }, { passive: true });

  return {
    beginFrame(renderer) {
      // Count every pass of a frame, not only the last one.
      renderer.info.autoReset = false;
      renderer.info.reset();
    },
    frame(dt, renderer, raceScene) {
      const race = window.__game?.race;
      if (scene?.scene !== raceScene) {
        finishRace();
        scene = { scene: raceScene, label: race && `${race.config.trackId}/${race.config.weather}` };
      }
      if (race && !race.paused && race.countdown <= 0 && !race.done && !document.hidden) times.push(dt);
      if (times.length > 36000) times.shift();
      if (race?.done && times.length) finishRace();
      if (!panel || (shown += dt) < 0.5) return;
      shown = 0;
      const { render, memory } = renderer.info;
      const canvas = renderer.domElement;
      const s = summary();
      const heap = performance.memory ? `${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : 'n/a';
      text.textContent = [
        `${scene.label || 'no race'}  ${getPipeline()?.qualityId}  tuning ${tuned ? 'on' : 'off'}  step ${getLevel()}`,
        `now ${getPipeline()?.fps} fps  ${s ? `race ${s.fps}  1% low ${s.low}` : ''}`,
        `${canvas.width}x${canvas.height}  calls ${render.calls}  tris ${(render.triangles / 1000).toFixed(0)}k`,
        `textures ${memory.textures}  geometries ${memory.geometries}  JS heap ${heap}`,
        ...results,
      ].join('\n');
    },
  };
}
