// APEX VELOCITY — In-race HUD: tach/speedo/gear/nitro, position, lap & timers, minimap, standings,
// event banners, countdown, wrong-way warning and on-screen driving controls.
import { h, icon, iconSvg, fmtTime, fmtLap, fmtShortTime, drawTrackMap, clear } from './dom.js';
import { RACE_MODES, DIFFICULTIES } from '../../../shared/catalog.js';

export class Hud {
  constructor({ input, onPause, onCamera }) {
    this.root = document.getElementById('hud');
    this.input = input;
    this.onPause = onPause;
    this.onCamera = onCamera;
    this.trackDef = null;
    this.modeDef = null;
    this.mapBase = null;
    this.mapT = null;
    this.mapCtx = null;
    this._bannerTimer = null;
    this._last = {};
    this._camLabel = 'CHASE';
    this._build();
  }

  _build() {
    const root = this.root;
    clear(root);
    // --- top bar ---
    this.elTrack = h('div', { class: 'hud-track' });
    this.elModeTag = h('div', { class: 'hud-mode-tag' });
    this.elTime = h('div', { class: 'hud-time', text: '0:00.000' });
    this.elLap = h('span', { class: 'cyan', text: 'LAP 1/1' });
    this.elLapTime = h('span', { text: '0.000' });
    this.elBest = h('span', { text: '--' });
    this.elSub = h('div', { class: 'hud-sub' },
      h('span', { class: 'lbl', text: 'LAP' }), this.elLap,
      h('span', { class: 'lbl', text: 'THIS LAP' }), this.elLapTime,
      h('span', { class: 'lbl', text: 'BEST' }), this.elBest,
    );
    this.elObjLabel = h('span', { text: '' });
    this.elObjVal = h('span', { class: 'obj-val', text: '' });
    this.elObjective = h('div', { class: 'hud-objective' }, this.elObjLabel, this.elObjVal);
    this.elFps = h('div', { class: 'hud-fps hidden' }, h('span', { text: '60' }), h('small', { text: 'FPS' }));
    this.btnCam = h('button', { class: 'hud-btn', title: 'Change camera (C)', html: iconSvg('camera', 20), onclick: () => this.onCamera?.() });
    this.btnTouch = h('button', { class: 'hud-btn', title: 'Toggle on-screen driving controls', html: iconSvg('gamepad', 20), onclick: () => { document.body.classList.toggle('touch-mode'); } });
    this.btnPause = h('button', { class: 'hud-btn', title: 'Pause (Esc)', html: iconSvg('settings', 20), onclick: () => this.onPause?.() });
    const top = h('div', { class: 'hud-top' },
      h('div', { class: 'hud-top-left' }, this.elTrack, this.elModeTag),
      h('div', { class: 'hud-top-center' }, this.elTime, this.elSub, this.elObjective),
      h('div', { class: 'hud-top-right' }, this.elFps, this.btnTouch, this.btnCam, this.btnPause),
    );

    // --- bottom-left: position, minimap, standings ---
    this.elPosNum = h('span', { class: 'p-num', text: '1' });
    this.elPosOf = h('span', { class: 'p-of', text: '/8' });
    this.elPosGap = h('span', { class: 'p-gap', text: '' });
    this.elPos = h('div', { class: 'hud-pos' },
      h('span', { class: 'p-lbl', text: 'POSITION' }), this.elPosNum, this.elPosOf, this.elPosGap);
    this.mapCanvas = h('canvas', { width: 380, height: 300 });
    this.mapCtx = this.mapCanvas.getContext('2d');
    this.elMinimap = h('div', { class: 'hud-minimap' }, this.mapCanvas, h('div', { class: 'mm-lbl', text: 'TRACK MAP' }));
    this.elStandings = h('div', { class: 'hud-standings' });
    const bl = h('div', { class: 'hud-bottom-left' }, this.elPos, this.elMinimap, this.elStandings);

    // --- bottom-right: tach + speed + gear + nitro/drift/damage ---
    const ARC_LEN = 254.47, CIRC = 339.29;
    this.arcLen = ARC_LEN;
    this.elTachArc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const tachSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tachSvg.setAttribute('class', 'tach');
    tachSvg.setAttribute('viewBox', '0 0 196 150');
    tachSvg.innerHTML = `
      <defs>
        <linearGradient id="tachGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#00e5ff"/><stop offset="55%" stop-color="#3a86ff"/><stop offset="85%" stop-color="#ffb703"/><stop offset="100%" stop-color="#ff3b5c"/>
        </linearGradient>
      </defs>
      <circle cx="98" cy="84" r="70" class="tach-bg"/>
      <circle cx="98" cy="84" r="54" class="tach-arc-bg" transform="rotate(135 98 84)" stroke-dasharray="${ARC_LEN} ${CIRC}"/>
      <circle cx="98" cy="84" r="54" class="tach-red" transform="rotate(135 98 84)" stroke-dasharray="${ARC_LEN * 0.16} ${CIRC}" stroke-dashoffset="${-ARC_LEN * 0.84}"/>
      <circle cx="98" cy="84" r="54" class="tach-arc" transform="rotate(135 98 84)"/>
      <line x1="98" y1="84" x2="98" y2="40" class="tach-needle"/>
      <circle cx="98" cy="84" r="5.5" class="tach-hub"/>
      <text x="36" y="52" fill="#5d6a7e" font-size="7" font-family="Rajdhani, sans-serif" font-weight="700" letter-spacing="1">RPM</text>
    `;
    this.elNeedle = tachSvg.querySelector('.tach-needle');
    this.elArc = tachSvg.querySelector('.tach-arc');
    this.elTachArc = this.elArc;
    this.elSpeedNum = h('div', { class: 'sp-num', text: '0' });
    this.elGearVal = h('div', { class: 'g-val', text: 'N' });
    this.elGauges = h('div', { class: 'hud-gauges' },
      tachSvg,
      h('div', { class: 'hud-speed' }, this.elSpeedNum, h('div', { class: 'sp-unit', text: 'KM/H' })),
      h('div', { class: 'hud-gear' }, h('span', { class: 'g-lbl', text: 'GEAR' }), this.elGearVal),
    );
    this.elNitroFill = h('div', { class: 'n-fill' });
    this.elNitroPct = h('span', { text: '0%' });
    this.elNitro = h('div', { class: 'hud-nitro' },
      h('div', { class: 'n-head' }, h('span', { html: `${iconSvg('nitro', 12)} NITRO` }), this.elNitroPct),
      h('div', { class: 'n-track' }, this.elNitroFill),
    );
    this.elDriftVal = h('div', { class: 'd-val', text: '0 m' });
    this.elDrift = h('div', { class: 'hud-drift' },
      h('div', { class: 'd-head' }, h('span', { text: 'DRIFT' }), h('span', { text: 'NITRO +' })),
      this.elDriftVal,
    );
    this.elDmgFill = h('div', { class: 'dm-fill' });
    this.elDamage = h('div', { class: 'hud-damage' }, h('span', { text: 'DAMAGE 0%' }), h('div', { class: 'dm-track' }, this.elDmgFill));
    this.elBoostTag = h('div', { class: 'hud-boost-tag', html: `${iconSvg('bolt', 12)} NITRO BOOST` });
    this.elDriftPop = h('div', { class: 'hud-drift-pop' }, h('small', { text: 'DRIFT SCORE' }), h('span', { text: '0' }));
    const br = h('div', { class: 'hud-bottom-right' },
      this.elBoostTag,
      h('div', { class: 'hud-cluster' }, this.elGauges, h('div', { class: 'hud-right-col' }, this.elNitro, this.elDrift, this.elDamage)),
    );

    // --- center messages ---
    this.elBanner = h('div', { class: 'hud-banner' });
    this.elBannerSub = h('div', { class: 'hud-banner-sub' });
    this.elCenterMsg = h('div', { class: 'hud-center-msg' }, this.elBanner, this.elBannerSub);
    this.elCountdown = h('div', { class: 'hud-countdown' });
    this.elWrongWay = h('div', { class: 'hud-wrongway', text: 'WRONG WAY' });

    // --- touch / mouse driving controls ---
    const tb = (cls, ctrl, icoName, label) => {
      const b = h('div', { class: `touch-btn ${cls}` }, h('span', { html: iconSvg(icoName, 20) }), h('span', { text: label }));
      this.input.bindButton(b, ctrl);
      return b;
    };
    this.touchControls = h('div', { class: 'touch-controls' },
      tb('tb-left', 'left', 'arrowLeft', 'LEFT'),
      tb('tb-right', 'right', 'arrowRight', 'RIGHT'),
      tb('tb-brake', 'brake', 'chevronDown', 'BRAKE'),
      tb('tb-throttle', 'throttle', 'nitro', 'GO'),
      tb('tb-hand', 'handbrake', 'drift', 'DRIFT'),
      tb('tb-nitro', 'nitro', 'bolt', 'NITRO'),
    );

    root.append(
      h('div', { class: 'hud-layer' }, top, bl, br, this.elCenterMsg, this.elCountdown, this.elWrongWay, this.elDriftPop, this.touchControls),
    );
    this.elCount = null;
  }

  setup(race) {
    this.trackDef = race.trackDef;
    this.modeDef = RACE_MODES[race.mode] || RACE_MODES.race;
    this.mode = race.mode;
    this.laps = race.laps;
    this.freeDrive = race.mode === 'free_drive';
    this.race = race;
    clear(this.elTrack);
    this.elTrack.append(h('span', { html: iconSvg('location', 15) }), document.createTextNode(race.trackDef.name), h('small', { text: race.eventLabel || `${race.modeDef?.name || this.modeDef.name} · ${DIFFICULTIES[race.difficulty]?.name || ''}` }));
    this.elModeTag.innerHTML = `${iconSvg(this.modeDef.icon || 'flag', 14)}<span>${this.modeDef.name}${race.weatherName ? ' · ' + race.weatherName : ''}</span>`;
    this._last = {};
    this.elStandings.innerHTML = '';
    this.elBanner.className = 'hud-banner'; this.elBanner.textContent = '';
    this.elBannerSub.className = 'hud-banner-sub'; this.elBannerSub.textContent = '';
    this.elWrongWay.classList.remove('on');
    this.elDriftPop.classList.remove('on');
    this.elBoostTag.classList.remove('on');
    this.elCountdown.innerHTML = '';
    // minimap base
    this.mapBase = document.createElement('canvas');
    this.mapBase.width = 380; this.mapBase.height = 300;
    this.mapT = drawTrackMap(this.mapBase, race.trackDef, { lineColor: '#9dc4f0', thickness: 4, grid: false });
  }

  show() { this.root.classList.add('on'); }
  hide() { this.root.classList.remove('on'); clear(this.elCountdown); }

  setFpsVisible(v) { this.elFps.classList.toggle('hidden', !v); }
  setFps(fps, qualityLabel) {
    this.elFps.firstChild.textContent = String(fps);
    this.elFps.lastChild.textContent = qualityLabel ? `${qualityLabel.toUpperCase()} FPS` : 'FPS';
  }
  setCameraLabel(label) { this._camLabel = label; }

  banner(text, sub = '', cls = '', duration = 1900) {
    this.elBanner.className = `hud-banner ${cls}`;
    this.elBanner.textContent = text;
    this.elBannerSub.className = 'hud-banner-sub';
    this.elBannerSub.textContent = sub;
    // force animation restart
    void this.elBanner.offsetWidth;
    this.elBanner.classList.add('show');
    if (sub) this.elBannerSub.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.elBanner.classList.remove('show');
      this.elBannerSub.classList.remove('show');
    }, duration);
  }

  countdown(text, sub = '', isGo = false, hide = false) {
    if (hide) { this.elCountdown.innerHTML = ''; return; }
    const el = h('div', { class: `hud-count ${isGo ? 'go' : ''}`, text });
    this.elCountdown.innerHTML = '';
    this.elCountdown.append(el);
    if (sub) this.elCountdown.append(h('div', { class: 'hud-count-sub', text: sub }));
  }

  _setText(el, key, value) {
    if (this._last[key] !== value) { this._last[key] = value; el.textContent = value; }
  }

  setStandings(rows) {
    // rows: [{name, isPlayer, position, gap, out}]
    const sig = rows.map((r) => `${r.name}:${r.position}:${r.out ? 1 : 0}:${r.gap}`).join('|');
    if (sig === this._standSig) return;
    this._standSig = sig;
    clear(this.elStandings);
    const shown = rows.slice(0, 6);
    for (const r of shown) {
      const row = h('div', { class: `hud-standing ${r.isPlayer ? 'you' : ''} ${r.out ? 'out' : ''}` },
        h('span', { class: 'hs-pos', text: String(r.position) }),
        h('span', { class: 'hs-name', text: r.isPlayer ? 'YOU' : r.name }),
        h('span', { class: 'hs-gap', text: r.gap || '' }),
      );
      this.elStandings.appendChild(row);
    }
    if (rows.length > 6) {
      const me = rows.find((r) => r.isPlayer);
      if (me && me.position > 6) {
        this.elStandings.appendChild(h('div', { class: 'hud-standing you' },
          h('span', { class: 'hs-pos', text: String(me.position) }), h('span', { class: 'hs-name', text: 'YOU' }), h('span', { class: 'hs-gap', text: me.gap || '' })));
      }
    }
  }

  /** Main per-frame HUD update. */
  update(f) {
    const tel = f.telemetry;
    if (!tel) return;
    const speed = Math.round(tel.speedKph);
    this._setText(this.elSpeedNum, 'speed', String(speed));
    this._setText(this.elGearVal, 'gear', String(tel.gear));
    this._setText(this.elTime, 'time', fmtTime(f.displayTimeMs != null ? f.displayTimeMs : f.timeMs));
    // tach
    const rpmN = Math.max(0, Math.min(1.05, tel.rpmNorm || 0));
    const off = this.arcLen * (1 - Math.min(1, rpmN));
    const arcDash = `${this.arcLen} 339.29`;
    if (this._last.arcDash !== arcDash) { this.elArc.setAttribute('stroke-dasharray', arcDash); this._last.arcDash = arcDash; }
    const offStr = off.toFixed(1);
    if (this._last.arcOff !== offStr) { this.elArc.setAttribute('stroke-dashoffset', offStr); this._last.arcOff = offStr; }
    const ang = (135 + 270 * Math.min(1, rpmN)) * Math.PI / 180;
    const nx = 98 + Math.cos(ang) * 40, ny = 84 + Math.sin(ang) * 40;
    const nStr = `${nx.toFixed(1)},${ny.toFixed(1)}`;
    if (this._last.needle !== nStr) { this.elNeedle.setAttribute('x2', nx.toFixed(1)); this.elNeedle.setAttribute('y2', ny.toFixed(1)); this._last.needle = nStr; }
    // nitro
    const nitroPct = Math.round(tel.nitro || 0);
    this._setText(this.elNitroPct, 'nitroPct', `${nitroPct}%`);
    const nw = `${Math.max(0, Math.min(100, nitroPct))}%`;
    if (this._last.nitroW !== nw) { this.elNitroFill.style.width = nw; this._last.nitroW = nw; }
    const boosting = !!tel.boosting;
    if (this._last.boosting !== boosting) {
      this.elNitro.classList.toggle('boosting', boosting);
      this.elBoostTag.classList.toggle('on', boosting);
      this._last.boosting = boosting;
    }
    this.elNitro.classList.toggle('ready', nitroPct >= 25);
    // drift readout
    const drifting = !!tel.drifting;
    if (this._last.drifting !== drifting) { this.elDrift.classList.toggle('on', drifting); this._last.drifting = drifting; }
    const driftTxt = drifting ? `${Math.round(tel.driftDist || 0)} m` : '—';
    this._setText(this.elDriftVal, 'driftVal', driftTxt);
    const scoreTxt = String(Math.round(tel.driftScore || 0));
    this._setText(this.elDriftPop.lastChild, 'driftScore', scoreTxt);
    // damage
    const dmg = Math.round(tel.damage || 0);
    const dmgStr = `DAMAGE ${dmg}%`;
    if (this._last.dmg !== dmgStr) {
      this.elDamage.firstChild.textContent = dmgStr;
      this.elDmgFill.style.width = `${Math.min(100, dmg)}%`;
      this._last.dmg = dmgStr;
    }
    // lap / times
    if (!this.freeDrive) {
      const lapTxt = `LAP ${f.lap}/${f.totalLaps}`;
      this._setText(this.elLap, 'lap', lapTxt);
      this._setText(this.elLapTime, 'lapTime', fmtLap(f.lapTimeMs));
      this._setText(this.elBest, 'best', f.bestLapMs != null ? fmtLap(f.bestLapMs) : '--:--');
    } else {
      this._setText(this.elLap, 'lap', 'FREE');
      this._setText(this.elLapTime, 'lapTime', fmtLap(f.lapTimeMs));
      this._setText(this.elBest, 'best', f.speedKphTop ? `${Math.round(f.speedKphTop)} km/h top` : '--');
    }
    // position
    const showPos = f.total > 1;
    if (this._last.showPos !== showPos) { this.elPos.style.display = showPos ? '' : 'none'; this._last.showPos = showPos; }
    if (showPos) {
      this._setText(this.elPosNum, 'posNum', String(f.position));
      this._setText(this.elPosOf, 'posOf', `/${f.total}`);
      this._setText(this.elPosGap, 'posGap', f.gapText || '');
      const gold = f.position === 1;
      if (this._last.posGold !== gold) { this.elPos.classList.toggle('gold', gold); this._last.posGold = gold; }
    }
    // objective by mode
    let objLabel = '', objVal = '', objCls = 'hud-objective';
    if (f.mode === 'elimination') {
      objLabel = 'ELIMINATION IN'; objVal = `${Math.max(0, f.elimIn || 0).toFixed(1)}s`;
      if ((f.elimIn || 0) < 5) objCls += ' warn';
    } else if (f.mode === 'checkpoint') {
      objLabel = `CHECKPOINT ${Math.min(f.cpCount, (f.checkpointPassed || 0) + 1)}/${f.cpCount}`; objVal = `${Math.max(0, f.cpTimer || 0).toFixed(1)}s`;
      objCls += (f.cpTimer || 0) < 5 ? ' warn' : ' safe';
    } else if (f.mode === 'knockout') {
      objLabel = 'KNOCKOUT · LAST PLACE OUT'; objVal = f.position === f.total ? 'AT RISK' : 'SAFE';
      if (f.position === f.total) objCls += ' warn'; else objCls += ' safe';
    } else if (f.mode === 'time_trial') {
      objLabel = 'TIME TRIAL'; objVal = f.finalLap ? 'FINAL LAP' : `${f.lapsLeft} LAPS LEFT`;
    } else if (f.mode === 'free_drive') {
      objLabel = 'FREE DRIVE'; objVal = 'NO LIMITS';
    } else {
      objLabel = f.finalLap ? 'FINAL LAP' : `LAP ${f.lap}/${f.totalLaps}`; objVal = f.finalLap ? 'PUSH NOW' : '';
      this.elObjective.style.display = f.finalLap ? '' : 'none'; // lap count is already shown above
      if (f.finalLap) objCls += ' safe';
    }
    this._setText(this.elObjLabel, 'objLabel', objLabel);
    this._setText(this.elObjVal, 'objVal', objVal);
    if (this._last.objCls !== objCls) { this.elObjective.className = objCls; this._last.objCls = objCls; }
    // wrong way
    const ww = !!f.wrongWay;
    if (this._last.ww !== ww) { this.elWrongWay.classList.toggle('on', ww); this._last.ww = ww; }
    // minimap
    this._drawMap(f);
    this._last.frame = f;
  }

  _drawMap(f) {
    const ctx = this.mapCtx, T = this.mapT, base = this.mapBase;
    if (!ctx || !T || !base) return;
    ctx.clearRect(0, 0, 380, 300);
    ctx.drawImage(base, 0, 0);
    // checkpoint gates
    if (f.mode === 'checkpoint' && this.race?.geom) {
      const geom = this.race.geom;
      for (let k = 1; k <= 8; k++) {
        const idx = geom.indexAtS((k / 8) * geom.length);
        const x = T.px(geom.px[idx]), y = T.pz(geom.pz[idx]);
        const passed = (f.checkpointPassed || 0) >= k;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = passed ? 'rgba(123,211,137,0.25)' : 'rgba(0,229,255,0.85)';
        ctx.fill();
        if (!passed) { ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.5; ctx.stroke(); }
      }
    }
    // cars
    if (f.mapCars) {
      for (const c of f.mapCars) {
        if (c.eliminated) continue;
        const x = T.px(c.x), y = T.pz(c.z);
        if (c.isPlayer) continue;
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = c.finished ? 'rgba(180,200,220,0.7)' : (c.color || '#ffb703');
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
      }
      const p = f.mapCars.find((c) => c.isPlayer);
      if (p) {
        const x = T.px(p.x), y = T.pz(p.z);
        const dx = Math.sin(p.yaw), dz = -Math.cos(p.yaw);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(dx, -dz) * 0 + Math.atan2(dx, dz) + Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3.2); ctx.lineTo(-5.5, 6); ctx.closePath();
        ctx.fillStyle = '#00e5ff'; ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 10; ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = '#021018'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.restore();
      }
    }
  }

  showDriftPop(score) {
    this.elDriftPop.classList.add('on');
    this.elDriftPop.lastChild.textContent = String(Math.round(score));
  }
  hideDriftPop() { this.elDriftPop.classList.remove('on'); }
}
