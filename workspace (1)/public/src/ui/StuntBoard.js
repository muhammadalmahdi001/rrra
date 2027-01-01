// Stunt leaderboard and awards, opened from a button on the main menu.
import { apiRequest } from '../config.js';
import { TRACKS } from '../../shared/catalog.js';

function el(tag, text, css) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (css) node.style.cssText = css;
  return node;
}

async function open() {
  const layer = el('div', null, 'position:fixed;inset:0;z-index:80;overflow:auto;background:#05070ef2;color:#fff;padding:24px;font-family:Rajdhani,sans-serif;font-size:18px');
  layer.setAttribute('role', 'dialog');
  const body = el('div', 'Loading…', 'max-width:640px;margin:0 auto');
  const close = el('button', 'Close', 'position:fixed;top:12px;right:12px;padding:8px 16px');
  const dismiss = () => {
    layer.remove();
    removeEventListener('keydown', onKey, true);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') dismiss();
  };
  close.addEventListener('click', dismiss);
  addEventListener('keydown', onKey, true);
  layer.append(close, body);
  document.body.append(layer);
  close.focus();

  try {
    const { totals, awards, boards } = await apiRequest('/api/stunts');
    body.replaceChildren(
      el('h2', 'Stunt career'),
      el('p', `${totals.totalScore.toLocaleString('en-US')} points · ${totals.nearMisses} near misses · ${totals.overtakes} overtakes`),
      el('h3', 'Awards'),
    );
    for (const award of awards) {
      const state = award.earned ? '★' : `${Math.floor(award.progress * 100)}%`;
      body.append(el('p', `${state}  ${award.name}: ${award.detail}`, award.earned ? 'color:#ffd166' : ''));
    }
    body.append(el('h3', 'Best scores by track'));
    for (const track of TRACKS) {
      const rows = boards[track.id] || [];
      const text = rows.map((r, i) => `${i + 1}. ${r.name} ${r.score.toLocaleString('en-US')}`).join(' · ');
      body.append(el('p', `${track.name || track.id}: ${text || 'no runs yet'}`));
    }
  } catch {
    body.textContent = 'The leaderboard needs the game server. It is not available offline.';
  }
}

/** Adds a Stunts button next to Settings whenever the menu is on screen. */
export function watchMenu() {
  new MutationObserver(() => {
    for (const button of document.querySelectorAll('button')) {
      if (!/^\W*settings\W*$/i.test(button.textContent) || button.parentElement.querySelector('[data-stunts]')) continue;
      const mine = el('button', 'Stunts');
      mine.className = button.className;
      mine.dataset.stunts = '1';
      mine.addEventListener('click', open);
      button.after(mine);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
