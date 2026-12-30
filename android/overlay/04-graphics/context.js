// Android can take the WebGL context away (app switching, low memory). Pause, then rebuild.
import { TRACK_BY_ID } from '/shared/catalog.js';
import { getEnvConfig, createEnvMap } from '/src/engine/Environment.js';

export function watchContext(canvas, getViews) {
  if (!canvas) return;
  let notice = null;
  let timer = 0;

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    const race = window.__game?.race;
    if (race && !race.paused && !race.done) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
    }
    notice?.remove();
    notice = document.createElement('div');
    notice.className = 'gfx-notice';
    notice.textContent = 'Restoring graphics…';
    document.body.append(notice);
    // If Android never gives the context back, offer a restart instead of a black screen.
    timer = setTimeout(() => {
      const button = document.createElement('button');
      button.className = 'btn primary';
      button.textContent = 'Restart game';
      button.onclick = () => location.reload();
      notice.replaceChildren('Graphics could not be restored. Your saved progress is safe.', button);
    }, 5000);
  });

  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(timer);
    // Wait until three.js has rebuilt its own state.
    setTimeout(() => {
      try {
        rebuildEnvironments(getViews());
        notice?.remove();
        notice = null;
      } catch (err) {
        console.error('[graphics] restore failed', err);
        location.reload();
      }
    }, 0);
  });
}

// Environment maps are drawn on the GPU, so their pixels are gone after a loss.
function rebuildEnvironments({ showroom, pipeline }) {
  if (showroom) {
    showroom.envMap.dispose();
    showroom.envMap = createEnvMap(showroom.renderer, showroom.cfg, 256);
    showroom.scene.environment = showroom.envMap;
  }
  const race = window.__game?.race;
  if (!race || !pipeline) return;
  const cfg = getEnvConfig(TRACK_BY_ID[race.config.trackId].env, race.config.weather);
  const map = createEnvMap(pipeline.renderer, cfg);
  race.scene.environment = map;
  // The game only disposes its own map, so free this one with the race.
  const dispose = race.world.dispose;
  race.world.dispose = () => { map.dispose(); dispose(); };
}
