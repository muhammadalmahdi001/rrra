// Player choices for the extra HUD and feel features, kept in this browser.
const KEY = 'apex.options';
export const LABELS = {
  popups: 'Score popups',
  proximity: 'Nearby car warning',
  vibration: 'Vibration',
  speedBlur: 'Speed blur',
};
export const options = { popups: true, proximity: true, vibration: true, speedBlur: true };

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const name of Object.keys(options)) if (typeof saved[name] === 'boolean') options[name] = saved[name];
} catch {
  /* storage blocked or damaged: keep the defaults */
}

export function setOption(name, value) {
  options[name] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch {
    /* storage blocked */
  }
}

/** Adds the checkboxes to the game's Settings card whenever it opens. */
export function watchSettings(onChange) {
  new MutationObserver(() => {
    for (const title of document.querySelectorAll('.card h3')) {
      const row = title.textContent === 'Settings' && title.parentElement.querySelector('.row');
      if (!row || row.querySelector('[data-extra]')) continue;
      for (const [name, text] of Object.entries(LABELS)) {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = options[name];
        box.addEventListener('change', () => {
          setOption(name, box.checked);
          onChange?.(name, box.checked);
        });
        const label = document.createElement('label');
        label.dataset.extra = name;
        label.className = 'lbl2';
        label.append(box, ` ${text}`);
        row.append(label);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
