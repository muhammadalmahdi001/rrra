// How to do the two boost moves, shown under the menu's controls text.
const TEXT = [
  'Perfect boost: while boosting, let go of Nitro and press again straight away, 0.4 to 1.1 seconds after your first press. Stronger, and uses less nitro.',
  'Surge: tap Nitro twice quickly with a full tank. One long push that keeps going without the button. Brake to cancel.',
];

function add() {
  for (const node of document.querySelectorAll('p, div, span, small')) {
    const holds = [...node.childNodes].some((c) => c.textContent.includes('Keyboard:'));
    if (!holds || node.querySelector('[data-boost-help]') || node.closest('[data-boost-help]')) continue;
    const help = document.createElement('div');
    help.dataset.boostHelp = '1';
    for (const line of TEXT) help.append(Object.assign(document.createElement('p'), { textContent: line }));
    node.append(help);
    return;
  }
}

/** Only shows the help once the boost moves are actually in the game. */
export async function watchBoostHelp() {
  try {
    await import('../physics/boost.js');
  } catch {
    return;
  }
  new MutationObserver(add).observe(document.body, { childList: true, subtree: true });
  add();
}
