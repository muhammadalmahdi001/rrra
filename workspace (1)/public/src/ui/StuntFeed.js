// On-screen stunt popups and running score.
const CSS = `
#stunt-feed { position: fixed; top: 22%; left: 50%; transform: translateX(-50%); z-index: 40;
  pointer-events: none; text-align: center; font-family: Orbitron, sans-serif; }
#stunt-feed .pop { font-size: clamp(16px, 3vw, 28px); font-weight: 900; color: #fff;
  text-shadow: 0 2px 8px #000; animation: stunt-pop 1.6s ease-out forwards; }
#stunt-feed .pop.bad { color: #ff5a4d; }
#stunt-feed .total { font-size: 14px; color: #ffd166; text-shadow: 0 1px 4px #000; }
@keyframes stunt-pop {
  0% { opacity: 0; transform: scale(0.6); }
  12% { opacity: 1; transform: scale(1.1); }
  75% { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: translateY(-24px); }
}
@media (prefers-reduced-motion: reduce) { #stunt-feed .pop { animation-name: stunt-fade; } }
@keyframes stunt-fade { 0%, 75% { opacity: 1; } 100% { opacity: 0; } }
`;

export class StuntFeed {
  constructor(doc = document) {
    this.doc = doc;
    const style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.append(style);
    this.root = doc.createElement('div');
    this.root.id = 'stunt-feed';
    this.root.setAttribute('aria-live', 'polite');
    this.total = doc.createElement('div');
    this.total.className = 'total';
    this.root.append(this.total);
    doc.body.append(this.root);
  }

  show({ label, points, combo }, score) {
    const pop = this.doc.createElement('div');
    pop.className = points ? 'pop' : 'pop bad';
    const multiplier = combo > 1 ? ` x${combo}` : '';
    pop.textContent = points ? `${label} +${points}${multiplier}` : label;
    pop.addEventListener('animationend', () => pop.remove());
    this.root.insertBefore(pop, this.total);
    while (this.root.children.length > 5) this.root.firstChild.remove();
    this.total.textContent = score ? `STUNT SCORE ${score.toLocaleString('en-US')}` : '';
  }

  clear() {
    this.root.replaceChildren(this.total);
    this.total.textContent = '';
  }
}
