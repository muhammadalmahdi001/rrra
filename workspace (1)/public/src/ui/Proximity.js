// Glows at the screen edges when a car is alongside or closing from behind.
const EDGES = {
  left: 'left:0;top:30%;width:14px;height:40%;background:linear-gradient(90deg,#ff9f1c,transparent)',
  right: 'right:0;top:30%;width:14px;height:40%;background:linear-gradient(270deg,#ff9f1c,transparent)',
  behind: 'left:35%;bottom:0;width:30%;height:10px;background:linear-gradient(0deg,#ff9f1c,transparent)',
};

export class Proximity {
  constructor() {
    this.edges = {};
    for (const [name, css] of Object.entries(EDGES)) {
      const edge = document.createElement('div');
      edge.style.cssText = `position:fixed;z-index:30;pointer-events:none;opacity:0;transition:opacity .12s;${css}`;
      document.body.append(edge);
      this.edges[name] = edge;
    }
  }

  update(warnings) {
    for (const [name, edge] of Object.entries(this.edges)) {
      edge.style.opacity = (warnings[name] || 0).toFixed(2);
    }
  }

  hide() {
    this.update({});
  }
}
