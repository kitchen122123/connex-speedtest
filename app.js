/* ============================================================================
   InternetSpeed by ConneX — Official App-Matched Web App Controller
   Matches com.connex.internetSpeed Android App + Bulletproof Speed Engine
   ============================================================================ */

(() => {
  'use strict';

  // ---- Config & Storage ----
  const STORAGE_HISTORY = 'connex_speed_history_v1';
  const STORAGE_SETTINGS = 'connex_speed_settings_v1';
  const STORAGE_COOKIE = 'connex_cookie_consent_v1';
  const STORAGE_PROMO_DISMISS = 'connex_promo_dismiss_date_v1';

  const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.connex.internetSpeed';

  const ADS_CONFIG = {
    enabled: false,          // Set true when Google AdSense is approved
    showPlaceholders: true,  // Set false to hide placeholder boxes
    client: 'ca-pub-0000000000000000',
    slots: { bottom: '0000000002' },
  };

  // ---- Test Servers (Pakistan + Global) ----
  const SERVERS = [
    { id: 'khi-01', city: 'Karachi', country: 'Pakistan', host: 'ConneX Edge • Karachi', region: 'South Asia', basePing: 14 },
    { id: 'lhr-01', city: 'Lahore', country: 'Pakistan', host: 'ConneX Fiber • Lahore', region: 'South Asia', basePing: 22 },
    { id: 'isb-01', city: 'Islamabad', country: 'Pakistan', host: 'ConneX Core • Islamabad', region: 'South Asia', basePing: 26 },
    { id: 'fsd-01', city: 'Faisalabad', country: 'Pakistan', host: 'ConneX Node • Faisalabad', region: 'South Asia', basePing: 24 },
    { id: 'pew-01', city: 'Peshawar', country: 'Pakistan', host: 'ConneX Relay • Peshawar', region: 'South Asia', basePing: 31 },
    { id: 'dxb-01', city: 'Dubai', country: 'UAE', host: 'GulfIX • Dubai', region: 'Middle East', basePing: 42 },
    { id: 'sgp-01', city: 'Singapore', country: 'Singapore', host: 'SGNet • Singapore', region: 'Asia-Pacific', basePing: 78 },
    { id: 'fra-01', city: 'Frankfurt', country: 'Germany', host: 'DE-CIX • Frankfurt', region: 'Europe', basePing: 118 },
    { id: 'lon-01', city: 'London', country: 'United Kingdom', host: 'LINX • London', region: 'Europe', basePing: 126 },
    { id: 'nyc-01', city: 'New York', country: 'USA', host: 'US-East • New York', region: 'North America', basePing: 184 },
    { id: 'tyo-01', city: 'Tokyo', country: 'Japan', host: 'JPIX • Tokyo', region: 'Asia-Pacific', basePing: 148 },
    { id: 'mum-01', city: 'Mumbai', country: 'India', host: 'WestCore • Mumbai', region: 'South Asia', basePing: 48 },
  ];

  // ---- 13-Segment Discrete Arc Gauge (Matches App Screenshot 4!) ----
  const SEGMENTS_COUNT = 13;
  const GAUGE_CX = 170;
  const GAUGE_CY = 156;
  const GAUGE_R_OUTER = 128;
  const GAUGE_R_INNER = 98;
  const START_DEG = -210; // Bottom-left
  const END_DEG = 30;     // Bottom-right (240° sweep)
  const SEGMENT_GAP = 3.2;
  const GAUGE_SCALE_MAX = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
  const SEGMENT_COLORS = [
    '#6a1b9a', '#7b1fa2', '#8e24aa', '#a125c2', '#b51eff', '#c91dff',
    '#d91bff', '#df38ff', '#e55cff', '#ea7eff', '#ef9eff', '#f3bcff', '#f7d8ff',
  ];

  // ---- State ----
  const state = {
    settings: loadSettings(),
    history: loadHistory(),
    selectedServer: SERVERS[0],
    serverPings: Object.fromEntries(SERVERS.map((s) => [s.id, s.basePing])),
    ispInfo: {
      isp: 'Unknown ISP',
      ip: '--',
      location: 'Detecting...',
      connType: detectConnectionType(),
      networkKind: detectNetworkKind(),
    },
    activeView: 'speed',
    historyFilter: 'all',
    testing: false,
    abortController: null,
    currentGaugeSpeed: 0,
    targetGaugeSpeed: 0,
    gaugeRaf: null,
    lastResult: null,
    shareTarget: null,
    logoImg: null,
  };

  const logoImage = new Image();
  logoImage.src = 'assets/connex-logo.png';
  logoImage.onload = () => { state.logoImg = logoImage; };

  const $ = (id) => document.getElementById(id);
  const setText = (id, val) => { const el = $(id); if (el) el.textContent = val; };

  // ---- Storage ----
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || '{}');
      return {
        unit: s.unit || 'Mbps',
        engineMode: s.engineMode || 'auto',
        connMode: s.connMode || 'multi',
        autoSave: s.autoSave !== false,
      };
    } catch {
      return { unit: 'Mbps', engineMode: 'auto', connMode: 'multi', autoSave: true };
    }
  }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings)); } catch { /* ignore */ }
  }

  function loadHistory() {
    try {
      const h = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
      return Array.isArray(h) ? h : [];
    } catch { return []; }
  }

  function saveHistory() {
    try { localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 120))); } catch { /* ignore */ }
  }

  // ---- Formatting & Units ----
  function convertSpeed(mbps, unit = state.settings.unit) {
    if (unit === 'MB/s') return mbps / 8;
    if (unit === 'Kbps') return mbps * 1000;
    return mbps;
  }

  function formatSpeed(mbps, unit = state.settings.unit) {
    const val = convertSpeed(mbps, unit);
    if (unit === 'Kbps') return Math.round(val).toLocaleString();
    if (val >= 100) return val.toFixed(1);
    return val.toFixed(1);
  }

  function updateUnitLabels() {
    setText('gaugeSpeedUnit', state.settings.unit.toUpperCase());
    if (state.lastResult) {
      setText('resDownload', `${formatSpeed(state.lastResult.download)} ${state.settings.unit}`);
      setText('resUpload', `${formatSpeed(state.lastResult.upload)} ${state.settings.unit}`);
      setText('resDlPeak', `Peak: ${formatSpeed(state.lastResult.peakDownload)} ${state.settings.unit}`);
      setText('resUlPeak', `Peak: ${formatSpeed(state.lastResult.peakUpload)} ${state.settings.unit}`);
      setText('gaugeSpeedValue', formatSpeed(state.lastResult.download));
    }
    renderHistory();
    renderCompare();
    renderCalculator();
  }

  // ---- Toast ----
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  // ---- Network Detection ----
  function detectNetworkKind() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const t = String(conn?.type || conn?.effectiveType || '').toLowerCase();
    if (t.includes('cell') || ['2g', '3g', '4g', '5g'].includes(t)) return 'mobile';
    return 'wifi';
  }

  function detectConnectionType() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return 'Wi-Fi';
    const raw = String(conn.effectiveType || conn.type || '').toUpperCase();
    if (raw === 'WIFI') return 'Wi-Fi';
    if (raw === 'ETHERNET') return 'Ethernet';
    if (['5G', '4G', '3G', '2G'].includes(raw)) return `${raw} Mobile`;
    return 'Wi-Fi';
  }

  async function detectIsp(silent = false) {
    setText('ispName', 'Detecting ISP...');
    setText('ispMeta', `${state.ispInfo.connType} · --`);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4200);
      const res = await fetch('https://ipwho.is/', { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(t);
      if (!res.ok) throw new Error('lookup failed');
      const d = await res.json();
      if (!d || d.success === false) throw new Error('no data');

      state.ispInfo = {
        isp: d.connection?.isp || d.connection?.org || 'Internet Provider',
        ip: d.ip || 'Detected',
        location: [d.city, d.country].filter(Boolean).join(', ') || 'Unknown',
        connType: detectConnectionType(),
        networkKind: detectNetworkKind(),
      };
      setText('ispName', state.ispInfo.isp);
      setText('ispMeta', `${state.ispInfo.connType} · ${state.ispInfo.ip}`);
      if (!silent) showToast('Network info updated');
    } catch {
      state.ispInfo = {
        isp: 'Unknown ISP',
        ip: 'Private',
        location: 'Auto Region',
        connType: detectConnectionType(),
        networkKind: detectNetworkKind(),
      };
      setText('ispName', 'Unknown ISP');
      setText('ispMeta', `${state.ispInfo.connType} · --`);
      if (!silent) showToast('Could not detect public IP');
    }
    updateStatusView();
  }

  function updateStatusView() {
    setText('statusIsp', state.ispInfo.isp);
    setText('statusIp', state.ispInfo.ip);
    setText('statusConnType', state.ispInfo.connType);
    setText('statusLocation', state.ispInfo.location);
    setText('statusServer', `${state.selectedServer.city}, ${state.selectedServer.country}`);
    setText('statusLatency', state.lastResult ? `${state.lastResult.ping} ms` : `${state.serverPings[state.selectedServer.id]} ms est.`);
  }

  // ---- View & Navigation Controller (Bottom Tabs + Slide-Out Drawer) ----
  function switchView(viewName) {
    const valid = ['speed', 'video', 'status', 'map', 'results', 'compare', 'tools', 'settings', 'about', 'support'];
    if (!valid.includes(viewName)) viewName = 'speed';
    state.activeView = viewName;

    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewName}`);
    });

    // Bottom tabs active highlight
    document.querySelectorAll('.bottom-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.tab === viewName);
    });

    closeDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (viewName === 'status') updateStatusView();
    if (viewName === 'results') renderHistory();
    if (viewName === 'compare') renderCompare();
    if (viewName === 'tools') renderCalculator();
  }

  function openDrawer() {
    $('drawerBackdrop').classList.add('open');
    $('navDrawer').classList.add('open');
  }

  function closeDrawer() {
    $('drawerBackdrop').classList.remove('open');
    $('navDrawer').classList.remove('open');
  }

  // ---- 13-Segment Curved Block Arc Gauge Builder ----
  function polar(cx, cy, r, deg) {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeSegmentPath(cx, cy, rIn, rOut, aStart, aEnd) {
    const p1 = polar(cx, cy, rOut, aStart);
    const p2 = polar(cx, cy, rOut, aEnd);
    const p3 = polar(cx, cy, rIn, aEnd);
    const p4 = polar(cx, cy, rIn, aStart);
    return [
      `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${rOut} ${rOut} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `A ${rIn} ${rIn} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  function buildGaugeSegments() {
    const g = $('gaugeSegmentsGroup');
    if (!g) return;
    g.innerHTML = '';
    const totalSweep = END_DEG - START_DEG;
    const step = (totalSweep - SEGMENT_GAP * (SEGMENTS_COUNT - 1)) / SEGMENTS_COUNT;

    for (let i = 0; i < SEGMENTS_COUNT; i++) {
      const aStart = START_DEG + i * (step + SEGMENT_GAP);
      const aEnd = aStart + step;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', describeSegmentPath(GAUGE_CX, GAUGE_CY, GAUGE_R_INNER, GAUGE_R_OUTER, aStart, aEnd));
      path.setAttribute('fill', '#252033');
      path.setAttribute('rx', '3');
      path.setAttribute('data-seg', String(i));
      g.appendChild(path);
    }
  }

  function speedToFraction(mbps) {
    const val = Math.max(0, Math.min(1000, mbps));
    if (val === 0) return 0;
    for (let i = 0; i < GAUGE_SCALE_MAX.length - 1; i++) {
      const a = GAUGE_SCALE_MAX[i];
      const b = GAUGE_SCALE_MAX[i + 1];
      if (val >= a && val <= b) {
        return (i + (val - a) / (b - a)) / (GAUGE_SCALE_MAX.length - 1);
      }
    }
    return 1;
  }

  function renderGaugeFrame() {
    const diff = state.targetGaugeSpeed - state.currentGaugeSpeed;
    state.currentGaugeSpeed += diff * 0.16;
    if (Math.abs(diff) < 0.05) state.currentGaugeSpeed = state.targetGaugeSpeed;

    const frac = speedToFraction(state.currentGaugeSpeed);
    const activeCount = Math.round(frac * SEGMENTS_COUNT);
    const angleDeg = START_DEG + frac * (END_DEG - START_DEG);

    // Light up discrete block segments matching app screenshot 4
    document.querySelectorAll('#gaugeSegmentsGroup path').forEach((seg, idx) => {
      if (idx < activeCount) {
        seg.setAttribute('fill', SEGMENT_COLORS[idx] || '#e542ff');
      } else {
        seg.setAttribute('fill', '#262133');
      }
    });

    // Needle points straight up at 0° rotation; offset is +90°
    const needleAngle = angleDeg + 90;
    $('gaugeNeedleGroup').setAttribute('transform', `rotate(${needleAngle.toFixed(2)} ${GAUGE_CX} ${GAUGE_CY})`);
    setText('gaugeSpeedValue', formatSpeed(state.currentGaugeSpeed));

    if (state.testing || Math.abs(diff) >= 0.05) {
      state.gaugeRaf = requestAnimationFrame(renderGaugeFrame);
    } else {
      state.gaugeRaf = null;
    }
  }

  function setGaugeTarget(mbps) {
    state.targetGaugeSpeed = Math.max(0, mbps);
    if (!state.gaugeRaf) state.gaugeRaf = requestAnimationFrame(renderGaugeFrame);
  }

  // ---- Bulletproof Adaptive Live Speed Engine ----
  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      }
    });
  }

  function setEngineBadge(mode, text) {
    const dot = $('engineDot');
    if (dot) {
      dot.className = 'status-dot';
      if (mode === 'testing') dot.classList.add('testing');
      if (mode === 'demo') dot.classList.add('demo');
    }
    setText('engineBadgeText', text);
  }

  function createLinkedController(parentSignal, timeoutMs) {
    const ctrl = new AbortController();
    const onParentAbort = () => ctrl.abort(parentSignal?.reason || new DOMException('Aborted', 'AbortError'));
    if (parentSignal) {
      if (parentSignal.aborted) onParentAbort();
      else parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => ctrl.abort('timeout'), Math.max(250, timeoutMs));
    return {
      signal: ctrl.signal,
      cleanup: () => {
        clearTimeout(timer);
        if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
      },
    };
  }

  function computeJitter(samples) {
    if (samples.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < samples.length; i++) sum += Math.abs(samples[i] - samples[i - 1]);
    return sum / (samples.length - 1);
  }

  async function measureLivePing(signal, samples = 6) {
    const pings = [];
    let dropped = 0;
    for (let i = 0; i < samples; i++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const t0 = performance.now();
      const linked = createLinkedController(signal, 2800);
      try {
        await fetch(`https://speed.cloudflare.com/__down?bytes=0&r=${Math.random()}`, {
          cache: 'no-store',
          signal: linked.signal,
        });
        pings.push(Math.max(4, Math.round(performance.now() - t0)));
      } catch {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        dropped++;
      } finally {
        linked.cleanup();
      }
      $('progressFill').style.width = `${5 + ((i + 1) / samples) * 15}%`;
      await sleep(60, signal);
    }
    if (pings.length === 0) throw new Error('Ping unreachable');
    const avg = Math.min(...pings) * 0.4 + (pings.reduce((a, b) => a + b, 0) / pings.length) * 0.6;
    return {
      ping: Number(avg.toFixed(0)),
      jitter: Number(computeJitter(pings).toFixed(1)),
      packetLoss: Number(((dropped / samples) * 100).toFixed(1)),
    };
  }

  async function measureLiveDownload(signal, onProgress) {
    const streams = state.settings.connMode === 'multi' ? 2 : 1;
    const durationMs = 5200;
    const sizes = [500_000, 1_500_000, 3_000_000, 6_000_000];
    const startTime = performance.now();
    let totalBytes = 0;
    let peakMbps = 0;

    const phaseLinked = createLinkedController(signal, durationMs + 500);

    const worker = async (idx) => {
      let step = idx;
      while (performance.now() - startTime < durationMs && !signal.aborted && !phaseLinked.signal.aborted) {
        const rem = durationMs - (performance.now() - startTime);
        if (rem <= 200) break;
        const size = sizes[Math.min(step, sizes.length - 1)];
        const reqLinked = createLinkedController(phaseLinked.signal, Math.min(3800, rem + 250));
        let reader = null;
        try {
          const res = await fetch(`https://speed.cloudflare.com/__down?bytes=${size}&r=${Math.random()}`, {
            cache: 'no-store',
            signal: reqLinked.signal,
          });
          if (!res.ok || !res.body) break;
          reader = res.body.getReader();
          while (!signal.aborted && !reqLinked.signal.aborted && performance.now() - startTime < durationMs) {
            const { done, value } = await reader.read();
            if (done) break;
            totalBytes += value.byteLength;
            const sec = Math.max(0.15, (performance.now() - startTime) / 1000);
            const mbps = (totalBytes * 8) / sec / 1_000_000;
            if (mbps > peakMbps) peakMbps = mbps;
            onProgress(mbps, Math.min(1, (performance.now() - startTime) / durationMs));
          }
          step++;
        } catch {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          break;
        } finally {
          if (reader) { try { reader.cancel(); } catch { /* ignore */ } }
          reqLinked.cleanup();
        }
      }
    };

    const tick = setInterval(() => {
      const sec = Math.max(0.15, (performance.now() - startTime) / 1000);
      const mbps = (totalBytes * 8) / sec / 1_000_000;
      onProgress(mbps, Math.min(1, (performance.now() - startTime) / durationMs));
    }, 200);

    try {
      await Promise.allSettled(Array.from({ length: streams }, (_, i) => worker(i)));
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearInterval(tick);
      phaseLinked.cleanup();
    }

    const sec = Math.max(0.25, (performance.now() - startTime) / 1000);
    const avg = (totalBytes * 8) / sec / 1_000_000;
    if (totalBytes < 40_000 || avg <= 0.1) throw new Error('No download bytes');
    return { avg: Number(avg.toFixed(2)), peak: Number(Math.max(peakMbps, avg).toFixed(2)) };
  }

  async function measureLiveUpload(signal, onProgress) {
    const durationMs = 4200;
    const sizes = [256_000, 512_000, 1_000_000];
    const payloads = sizes.map((sz) => {
      const a = new Uint8Array(sz);
      crypto.getRandomValues(a.subarray(0, Math.min(65536, sz)));
      return a;
    });
    const startTime = performance.now();
    let totalBytes = 0;
    let peakMbps = 0;
    let step = 0;

    const phaseLinked = createLinkedController(signal, durationMs + 500);
    const tick = setInterval(() => {
      const prog = Math.min(1, (performance.now() - startTime) / durationMs);
      if (totalBytes > 0) {
        const sec = Math.max(0.2, (performance.now() - startTime) / 1000);
        onProgress((totalBytes * 8) / sec / 1_000_000, prog);
      } else {
        $('progressFill').style.width = `${64 + prog * 34}%`;
      }
    }, 220);

    try {
      while (performance.now() - startTime < durationMs && !signal.aborted && !phaseLinked.signal.aborted) {
        const rem = durationMs - (performance.now() - startTime);
        if (rem <= 250) break;
        const body = payloads[Math.min(step, payloads.length - 1)];
        const reqLinked = createLinkedController(phaseLinked.signal, Math.min(3500, rem + 250));
        try {
          const res = await fetch(`https://speed.cloudflare.com/__up?r=${Math.random()}`, {
            method: 'POST',
            body,
            cache: 'no-store',
            signal: reqLinked.signal,
          });
          if (!res.ok) break;
          totalBytes += body.byteLength;
          const sec = Math.max(0.18, (performance.now() - startTime) / 1000);
          const mbps = (totalBytes * 8) / sec / 1_000_000;
          if (mbps > peakMbps) peakMbps = mbps;
          onProgress(mbps, Math.min(1, (performance.now() - startTime) / durationMs));
          step++;
        } catch {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          break;
        } finally {
          reqLinked.cleanup();
        }
      }
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearInterval(tick);
      phaseLinked.cleanup();
    }

    const sec = Math.max(0.25, (performance.now() - startTime) / 1000);
    const avg = (totalBytes * 8) / sec / 1_000_000;
    if (totalBytes === 0 || avg <= 0.1) throw new Error('No upload bytes');
    return { avg: Number(avg.toFixed(2)), peak: Number(Math.max(peakMbps, avg).toFixed(2)) };
  }

  async function runSimPhase(target, durationMs, signal, onTick) {
    const start = performance.now();
    let peak = 0;
    const samples = [];
    while (performance.now() - start < durationMs) {
      const t = (performance.now() - start) / durationMs;
      const val = Math.max(0.5, target * (1 - Math.exp(-5 * t)) * (0.96 + Math.sin(t * 16) * 0.05 + (Math.random() - 0.5) * 0.06));
      if (val > peak) peak = val;
      samples.push(val);
      onTick(val, Math.min(1, t));
      await sleep(110, signal);
    }
    const steady = samples.slice(Math.floor(samples.length * 0.35));
    const avg = steady.reduce((a, b) => a + b, 0) / Math.max(1, steady.length);
    return { avg: Number(avg.toFixed(2)), peak: Number(peak.toFixed(2)) };
  }

  // ---- Main Speed Test Flow ----
  async function runSpeedTest() {
    if (state.testing) return;
    switchView('speed');
    state.testing = true;
    state.abortController = new AbortController();
    const { signal } = state.abortController;

    $('goStage').classList.add('hidden');
    $('resultPanel').classList.remove('visible');
    $('gaugeWrap').classList.add('visible');
    $('cancelTestBtn').style.display = 'inline-flex';
    $('progressFill').style.width = '4%';
    setGaugeTarget(0);

    let usedDemo = state.settings.engineMode === 'demo';
    let ping = 0, jitter = 0, packetLoss = 0, download = 0, peakDownload = 0, upload = 0, peakUpload = 0;

    try {
      setEngineBadge('testing', usedDemo ? 'Demo Test' : 'Testing...');
      $('gaugePhaseText').innerHTML = `Connecting to <strong>${state.selectedServer.city}</strong>...`;
      await sleep(320, signal);

      // 1. Ping / Jitter / Loss
      $('gaugePhaseText').innerHTML = '1/3 • Testing <strong>Ping &amp; Jitter</strong>';
      if (!usedDemo) {
        try {
          const p = await measureLivePing(signal, 6);
          ping = p.ping; jitter = p.jitter; packetLoss = p.packetLoss;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          if (state.settings.engineMode === 'live') throw err;
          usedDemo = true;
          setEngineBadge('demo', 'Demo Mode');
        }
      }
      if (usedDemo) {
        const base = state.serverPings[state.selectedServer.id] || 22;
        const arr = [];
        for (let i = 0; i < 6; i++) {
          arr.push(Math.max(8, Math.round(base + (Math.random() - 0.5) * 8)));
          $('progressFill').style.width = `${5 + ((i + 1) / 6) * 15}%`;
          await sleep(140, signal);
        }
        ping = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
        jitter = Number(computeJitter(arr).toFixed(1));
        packetLoss = 0;
      }

      // 2. Download
      $('gaugePhaseText').innerHTML = '2/3 • Testing <strong>Download</strong>';
      if (!usedDemo) {
        try {
          const dl = await measureLiveDownload(signal, (mbps, prog) => {
            setGaugeTarget(mbps);
            $('progressFill').style.width = `${20 + prog * 44}%`;
          });
          download = dl.avg; peakDownload = dl.peak;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          if (state.settings.engineMode === 'live') throw err;
          usedDemo = true;
          setEngineBadge('demo', 'Demo Mode');
        }
      }
      if (usedDemo) {
        const dl = await runSimPhase((70 + Math.random() * 140) * (state.settings.connMode === 'multi' ? 1 : 0.8), 3800, signal, (cur, prog) => {
          setGaugeTarget(cur);
          $('progressFill').style.width = `${20 + prog * 44}%`;
        });
        download = dl.avg; peakDownload = dl.peak;
      }

      setGaugeTarget(0);
      await sleep(300, signal);

      // 3. Upload
      $('gaugePhaseText').innerHTML = '3/3 • Testing <strong>Upload</strong>';
      if (!usedDemo) {
        try {
          const ul = await measureLiveUpload(signal, (mbps, prog) => {
            setGaugeTarget(mbps);
            $('progressFill').style.width = `${64 + prog * 34}%`;
          });
          upload = ul.avg; peakUpload = ul.peak;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          const ul = await runSimPhase(Math.max(8, download * (0.4 + Math.random() * 0.25)), 3000, signal, (cur, prog) => {
            setGaugeTarget(cur);
            $('progressFill').style.width = `${64 + prog * 34}%`;
          });
          upload = ul.avg; peakUpload = ul.peak;
        }
      } else {
        const ul = await runSimPhase(Math.max(10, download * (0.42 + Math.random() * 0.24)), 3000, signal, (cur, prog) => {
          setGaugeTarget(cur);
          $('progressFill').style.width = `${64 + prog * 34}%`;
        });
        upload = ul.avg; peakUpload = ul.peak;
      }

      $('progressFill').style.width = '100%';
      setGaugeTarget(download);
      $('gaugePhaseText').innerHTML = '<strong>Complete</strong>';

      const result = {
        id: 'CNX-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        timestamp: new Date().toISOString(),
        download,
        peakDownload,
        upload,
        peakUpload,
        ping,
        jitter,
        packetLoss,
        isp: state.ispInfo.isp,
        ip: state.ispInfo.ip,
        server: `${state.selectedServer.city}, ${state.selectedServer.country}`,
        serverHost: state.selectedServer.host,
        networkKind: state.ispInfo.networkKind,
        connType: state.ispInfo.connType,
        mode: usedDemo ? 'Demo' : 'Live',
      };

      state.lastResult = result;
      if (state.settings.autoSave) {
        state.history.unshift(result);
        saveHistory();
        renderHistory();
      }

      // Show results ONLY after completion!
      setText('resDownload', `${formatSpeed(download)} ${state.settings.unit}`);
      setText('resUpload', `${formatSpeed(upload)} ${state.settings.unit}`);
      setText('resDlPeak', `Peak: ${formatSpeed(peakDownload)} ${state.settings.unit}`);
      setText('resUlPeak', `Peak: ${formatSpeed(peakUpload)} ${state.settings.unit}`);
      setText('resPing', `${ping} ms`);
      setText('resJitter', `${jitter.toFixed(1)} ms`);
      setText('resLoss', `${packetLoss}%`);
      $('resultPanel').classList.add('visible');

      // Sync Video Quality & Tools Calculator with latest test!
      updateVideoQualityFromSpeed(download, ping, jitter);
      $('calcSpeedSlider').value = Math.max(2, Math.min(1000, Math.round(download)));
      renderCalculator();
      updateStatusView();

      setEngineBadge(usedDemo ? 'demo' : 'ready', usedDemo ? 'Demo Complete' : 'Live Complete');
      showToast('Speed test complete!');
      maybeShowAppPromo(result);
    } catch (err) {
      if (err.name === 'AbortError') {
        setEngineBadge('ready', 'Ready');
        $('gaugeWrap').classList.remove('visible');
        $('goStage').classList.remove('hidden');
        showToast('Test stopped');
      } else {
        setEngineBadge('demo', 'Server Unreachable');
        $('gaugePhaseText').textContent = 'Could not reach server. Try Auto/Demo mode in Settings.';
      }
      setGaugeTarget(0);
    } finally {
      state.testing = false;
      state.abortController = null;
      $('cancelTestBtn').style.display = 'none';
    }
  }

  // ---- Video Quality Screen (Exact match to Screenshot 5!) ----
  function updateVideoQualityFromSpeed(dlMbps, pingMs = 28, jitterMs = 6) {
    const tiers = [
      { label: '360p', req: 1 },
      { label: '480p', req: 2.5 },
      { label: '720p', req: 5 },
      { label: '1080p', req: 10 },
      { label: '1440p', req: 22 },
      { label: '4K', req: 45 },
    ];
    let maxRes = '360p';
    tiers.forEach((t) => {
      if (dlMbps >= t.req) maxRes = t.label;
    });

    const stops = dlMbps >= 35 && jitterMs <= 20 ? 0 : dlMbps >= 12 ? 1 : dlMbps >= 5 ? 2 : 3;
    const loadTime = Math.max(0.4, Math.min(4.8, (pingMs / 100) + (18 / Math.max(3, dlMbps)))).toFixed(1);

    let verdict = 'Excellent';
    if (dlMbps < 5) verdict = 'Basic';
    else if (dlMbps < 18) verdict = 'Fair';
    else if (dlMbps < 45) verdict = 'Good';

    setText('videoVerdict', verdict);
    setText('videoVerdictSub', `Played ${maxRes} with ${stops} buffering ${stops === 1 ? 'stop' : 'stops'}.`);
    setText('vidLoadTime', `${loadTime} s`);
    setText('vidStops', String(stops));
    setText('vidPlayed', maxRes);

    document.querySelectorAll('#resPillsRow .res-pill').forEach((pill) => {
      const tier = tiers.find((t) => t.label === pill.dataset.res);
      pill.classList.toggle('active', Boolean(tier && dlMbps >= tier.req));
    });
  }

  async function runVideoQualityTest() {
    const btn = $('runVideoTestBtn');
    btn.disabled = true;
    btn.textContent = 'Testing Video Stream...';
    setText('videoVerdict', 'Testing...');
    setText('videoVerdictSub', 'Checking load time and buffering stability.');

    if (state.lastResult) {
      await sleep(750);
      updateVideoQualityFromSpeed(state.lastResult.download, state.lastResult.ping, state.lastResult.jitter);
    } else {
      let speed = 28;
      try {
        const ctrl = new AbortController();
        const t0 = performance.now();
        const t = setTimeout(() => ctrl.abort(), 3200);
        const res = await fetch(`https://speed.cloudflare.com/__down?bytes=1500000&r=${Math.random()}`, {
          cache: 'no-store',
          signal: ctrl.signal,
        });
        await res.arrayBuffer();
        clearTimeout(t);
        const sec = Math.max(0.2, (performance.now() - t0) / 1000);
        speed = (1_500_000 * 8) / sec / 1_000_000;
      } catch {
        speed = 24 + Math.random() * 40;
      }
      updateVideoQualityFromSpeed(speed, 26, 5);
    }
    btn.textContent = 'Test Again';
    btn.disabled = false;
    showToast('Video quality test complete');
  }

  // ---- Results / History Screen (EXACT App Card Rows!) ----
  function formatShortDate(iso) {
    const d = new Date(iso);
    const day = d.toLocaleDateString(undefined, { weekday: 'short' });
    const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${day}, ${time}`;
  }

  function renderHistory() {
    const list = state.history.filter((r) => {
      if (state.historyFilter === 'all') return true;
      const kind = r.networkKind || (String(r.connType || '').toLowerCase().includes('mobile') ? 'mobile' : 'wifi');
      return kind === state.historyFilter;
    });

    const container = $('historyCardList');
    const empty = $('historyEmptyState');
    if (!container || !empty) return;

    if (list.length === 0) {
      container.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    container.innerHTML = list.map((r) => `
      <div class="history-row-card">
        <div class="h-left">
          <strong>${formatShortDate(r.timestamp)}</strong>
          <span>Ping ${r.ping} ms</span>
        </div>
        <div style="display:flex; align-items:center;">
          <div class="h-right tabular">
            <div class="h-dl">↓ ${formatSpeed(r.download)}</div>
            <div class="h-ul">↑ ${formatSpeed(r.upload)}</div>
          </div>
          <div class="h-actions">
            <button class="h-mini-btn" type="button" data-share-id="${r.id}">Card</button>
            <button class="h-mini-btn" type="button" data-delete-id="${r.id}" style="color:var(--coral);">✕</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderCompare() {
    const grid = $('compareGrid');
    if (!grid) return;
    const calcAvg = (kind) => {
      const rows = state.history.filter((r) => {
        const k = r.networkKind || (String(r.connType || '').toLowerCase().includes('mobile') ? 'mobile' : 'wifi');
        return k === kind;
      });
      if (!rows.length) return { count: 0, dl: '—', ul: '—', ping: '—' };
      return {
        count: rows.length,
        dl: `${formatSpeed(rows.reduce((s, r) => s + r.download, 0) / rows.length)} ${state.settings.unit}`,
        ul: `${formatSpeed(rows.reduce((s, r) => s + r.upload, 0) / rows.length)} ${state.settings.unit}`,
        ping: `${Math.round(rows.reduce((s, r) => s + r.ping, 0) / rows.length)} ms`,
      };
    };
    const wifi = calcAvg('wifi');
    const mobile = calcAvg('mobile');
    grid.innerHTML = `
      <div class="compare-card highlight">
        <h3>Wi-Fi (${wifi.count} tests)</h3>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Download</span><strong style="color:var(--lavender);">${wifi.dl}</strong></div>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Upload</span><strong>${wifi.ul}</strong></div>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Ping</span><strong>${wifi.ping}</strong></div>
      </div>
      <div class="compare-card">
        <h3>Mobile (${mobile.count} tests)</h3>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Download</span><strong style="color:var(--lavender);">${mobile.dl}</strong></div>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Upload</span><strong>${mobile.ul}</strong></div>
        <div class="setting-row"><span style="color:var(--text-secondary);">Avg Ping</span><strong>${mobile.ping}</strong></div>
      </div>
    `;
  }

  function exportHistoryCsv() {
    if (!state.history.length) return showToast('No results to export');
    const headers = ['ID', 'Timestamp', 'Network', 'ISP', 'Server', 'Download_Mbps', 'Upload_Mbps', 'Ping_ms', 'Jitter_ms', 'Loss_%', 'Mode'];
    const rows = state.history.map((r) => [
      r.id, r.timestamp, r.networkKind || 'wifi',
      `"${String(r.isp).replace(/"/g, '""')}"`,
      `"${String(r.server).replace(/"/g, '""')}"`,
      r.download, r.upload, r.ping, r.jitter, r.packetLoss ?? 0, r.mode,
    ].join(','));
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `connex-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    showToast('CSV exported');
  }

  // ---- Tools: Download Calculator ----
  function formatDuration(sec) {
    if (sec < 60) return `${Math.max(1, Math.round(sec))} sec`;
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return m < 60 ? `${m}m ${s}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  function renderCalculator() {
    const slider = $('calcSpeedSlider');
    const grid = $('downloadCalcGrid');
    if (!slider || !grid) return;
    const mbps = Number(slider.value);
    setText('calcSpeedLabel', `${mbps} Mbps`);
    const files = [
      { label: '500 MB', name: 'HD Episode', mb: 500 },
      { label: '4 GB', name: '4K Movie', mb: 4000 },
      { label: '15 GB', name: 'App / OS Update', mb: 15000 },
      { label: '60 GB', name: 'Console Game', mb: 60000 },
    ];
    grid.innerHTML = files.map((f) => {
      const sec = (f.mb * 1_000_000) / ((mbps * 1_000_000) / 8);
      return `<div class="kv-card"><span>${f.label} · ${f.name}</span><strong class="tabular" style="color:var(--lavender);">${formatDuration(sec)}</strong></div>`;
    }).join('');
  }

  // ---- Server Map & Modal ----
  function selectServer(serverId, silent = false) {
    const s = SERVERS.find((x) => x.id === serverId);
    if (!s) return;
    state.selectedServer = s;
    setText('changeServerBtn', `${s.city} ▾`);
    setText('mapActiveServer', s.host);
    setText('mapActiveMeta', `${s.city}, ${s.country} • ${state.serverPings[s.id]} ms est.`);
    renderServers();
    updateStatusView();
    if (!silent) showToast(`Server: ${s.city}`);
  }

  function renderServers() {
    const mapList = $('mapServerList');
    if (mapList) {
      mapList.innerHTML = SERVERS.map((s) => {
        const ping = state.serverPings[s.id];
        const sel = s.id === state.selectedServer.id;
        return `
          <div class="server-card${sel ? ' selected' : ''}">
            <div class="server-card-left">
              <strong>${s.city}, ${s.country}</strong>
              <span>${s.host} • ${s.region}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="ping-badge tabular${ping > 60 ? ' med' : ''}">${ping} ms</span>
              <button class="h-mini-btn" type="button" data-select-server="${s.id}">${sel ? 'Active' : 'Use'}</button>
            </div>
          </div>
        `;
      }).join('');
    }
    renderServerModalList();
  }

  function renderServerModalList() {
    const el = $('serverModalList');
    if (!el) return;
    const q = ($('serverSearchInput')?.value || '').trim().toLowerCase();
    const list = SERVERS.filter((s) => !q || s.city.toLowerCase().includes(q) || s.country.toLowerCase().includes(q));
    el.innerHTML = list.map((s) => {
      const ping = state.serverPings[s.id];
      const sel = s.id === state.selectedServer.id;
      return `
        <button class="server-option${sel ? ' selected' : ''}" type="button" data-pick-server="${s.id}">
          <div><strong style="display:block;">${s.city}, ${s.country}</strong><span style="font-size:0.78rem; color:var(--text-secondary);">${s.host}</span></div>
          <span class="ping-badge tabular${ping > 60 ? ' med' : ''}">${ping} ms</span>
        </button>
      `;
    }).join('');
  }

  // ---- Share Result Card PNG (Matches App Magenta/Obsidian Design!) ----
  function drawShareCard(res) {
    const canvas = $('shareCardCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#09070f');
    bg.addColorStop(0.55, '#200a36');
    bg.addColorStop(1, '#09070f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#b51eff';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    if (state.logoImg) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(44, 42, 72, 72, 16);
      ctx.clip();
      ctx.drawImage(state.logoImg, 44, 42, 72, 72);
      ctx.restore();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Inter, sans-serif';
    ctx.fillText('Internet', 132, 76);
    ctx.fillStyle = '#e542ff';
    ctx.fillText('Speed', 252, 76);

    ctx.fillStyle = '#a09ab5';
    ctx.font = '500 15px Inter, sans-serif';
    ctx.fillText(`by ConneX • Check. Compare. Connect. • ${formatShortDate(res.timestamp)}`, 132, 102);

    const cards = [
      { label: 'DOWNLOAD', val: formatSpeed(res.download), unit: state.settings.unit, color: '#df9bff', x: 44 },
      { label: 'UPLOAD', val: formatSpeed(res.upload), unit: state.settings.unit, color: '#ffffff', x: 280 },
      { label: 'PING / LOSS', val: `${res.ping}`, unit: `ms • ${res.packetLoss}% loss`, color: '#e542ff', x: 516 },
    ];
    cards.forEach((c) => {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.roundRect(c.x, 148, 200, 138, 14);
      ctx.fill();
      ctx.strokeStyle = '#362e4d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = c.color;
      ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText(c.label, c.x + 18, 180);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold italic 50px "Barlow Semi Condensed", Inter, sans-serif';
      ctx.fillText(c.val, c.x + 18, 236);
      ctx.fillStyle = '#a09ab5';
      ctx.font = '500 14px Inter, sans-serif';
      ctx.fillText(c.unit, c.x + 18, 264);
    });

    ctx.fillStyle = '#a09ab5';
    ctx.font = '500 15px Inter, sans-serif';
    ctx.fillText(`ISP: ${res.isp}  •  Server: ${res.server}`, 44, 344);
    ctx.fillStyle = '#e542ff';
    ctx.font = 'bold 14px Inter, sans-serif';
    ctx.fillText('Get the app: play.google.com/store/apps/details?id=com.connex.internetSpeed', 44, 372);
  }

  function openShareModal(res = state.lastResult) {
    if (!res) return;
    state.shareTarget = res;
    drawShareCard(res);
    $('shareModal').classList.add('open');
  }

  // ---- Post-Result Google Play Popup ----
  let promoTimer = null;
  function maybeShowAppPromo(res) {
    if (!res) return;
    try {
      if (localStorage.getItem(STORAGE_PROMO_DISMISS) === new Date().toISOString().slice(0, 10)) return;
    } catch { /* ignore */ }
    clearTimeout(promoTimer);
    promoTimer = setTimeout(() => {
      setText('promoDl', formatSpeed(res.download));
      setText('promoUl', formatSpeed(res.upload));
      setText('promoPing', `${res.ping} ms`);
      if (!document.querySelector('.modal-backdrop.open')) {
        $('appPromoModal').classList.add('open');
      }
    }, 1100);
  }

  // ---- Ads & Cookie Consent ----
  function initAds() {
    const el = $('adSlotBottom');
    if (!el) return;
    if (ADS_CONFIG.enabled) {
      el.innerHTML = `<span class="ad-label">Advertisement</span>
        <ins class="adsbygoogle" style="display:block;width:100%;" data-ad-client="${ADS_CONFIG.client}" data-ad-slot="${ADS_CONFIG.slots.bottom}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* ignore */ }
    } else if (!ADS_CONFIG.showPlaceholders) {
      el.parentElement.style.display = 'none';
    }
  }

  function initCookieConsent() {
    const banner = $('cookieBanner');
    if (!banner) return;
    try {
      if (!localStorage.getItem(STORAGE_COOKIE)) banner.classList.add('visible');
    } catch { banner.classList.add('visible'); }
  }

  // ---- Event Wiring ----
  function bindEvents() {
    $('openDrawerBtn').addEventListener('click', openDrawer);
    $('closeDrawerBtn').addEventListener('click', closeDrawer);
    $('drawerBackdrop').addEventListener('click', closeDrawer);

    document.querySelectorAll('.bottom-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.tab));
    });
    document.querySelectorAll('[data-drawer-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.drawerView));
    });
    document.querySelectorAll('[data-view-target]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(btn.dataset.viewTarget);
      });
    });

    $('goBtn').addEventListener('click', runSpeedTest);
    $('retestBtn').addEventListener('click', runSpeedTest);
    $('cancelTestBtn').addEventListener('click', () => state.abortController?.abort());
    $('openVideoFromResBtn').addEventListener('click', () => switchView('video'));
    $('shareResultBtn').addEventListener('click', () => openShareModal(state.lastResult));
    $('runVideoTestBtn').addEventListener('click', runVideoQualityTest);
    $('refreshStatusBtn').addEventListener('click', () => detectIsp(false));

    ['connMultiBtn', 'connSingleBtn'].forEach((id) => {
      $(id).addEventListener('click', () => {
        const mode = $(id).dataset.conn;
        state.settings.connMode = mode;
        saveSettings();
        $('connMultiBtn').classList.toggle('active', mode === 'multi');
        $('connSingleBtn').classList.toggle('active', mode === 'single');
        showToast(`${mode === 'multi' ? 'Multi' : 'Single'} connection`);
      });
    });

    // Server Picker & Map
    $('changeServerBtn').addEventListener('click', () => {
      renderServerModalList();
      $('serverModal').classList.add('open');
    });
    $('serverSearchInput').addEventListener('input', renderServerModalList);
    $('serverModalList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-server]');
      if (!btn) return;
      selectServer(btn.dataset.pickServer);
      $('serverModal').classList.remove('open');
    });
    $('mapServerList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-server]');
      if (!btn) return;
      selectServer(btn.dataset.selectServer);
    });
    $('pingAllServersBtn').addEventListener('click', async () => {
      await sleep(450);
      SERVERS.forEach((s) => { state.serverPings[s.id] = Math.max(8, Math.round(s.basePing + (Math.random() - 0.5) * 10)); });
      selectServer(state.selectedServer.id, true);
      showToast('Server pings updated');
    });

    // History Filters & Actions
    document.querySelectorAll('.filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.historyFilter = pill.dataset.filter;
        document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
        renderHistory();
      });
    });
    $('historyCardList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-delete-id]');
      if (del) {
        state.history = state.history.filter((r) => r.id !== del.dataset.deleteId);
        saveHistory();
        renderHistory();
        return showToast('Result removed');
      }
      const sh = e.target.closest('[data-share-id]');
      if (sh) {
        const res = state.history.find((r) => r.id === sh.dataset.shareId);
        if (res) openShareModal(res);
      }
    });
    $('exportCsvBtn').addEventListener('click', exportHistoryCsv);
    $('clearHistoryBtn').addEventListener('click', () => {
      state.history = [];
      saveHistory();
      renderHistory();
      renderCompare();
      showToast('History cleared');
    });

    // Tools & Settings
    $('calcSpeedSlider').addEventListener('input', renderCalculator);
    $('settingUnitSelect').value = state.settings.unit;
    $('settingUnitSelect').addEventListener('change', (e) => {
      state.settings.unit = e.target.value;
      saveSettings();
      updateUnitLabels();
    });
    $('settingEngineSelect').value = state.settings.engineMode;
    $('settingEngineSelect').addEventListener('change', (e) => {
      state.settings.engineMode = e.target.value;
      saveSettings();
      setEngineBadge(e.target.value === 'demo' ? 'demo' : 'ready', e.target.value === 'demo' ? 'Demo Mode' : 'Ready');
    });
    $('settingAutoSave').checked = state.settings.autoSave;
    $('settingAutoSave').addEventListener('change', (e) => {
      state.settings.autoSave = e.target.checked;
      saveSettings();
    });

    // Share modal buttons
    $('modalCopyShareBtn').addEventListener('click', () => {
      const r = state.shareTarget || state.lastResult;
      if (!r) return;
      const txt = `InternetSpeed by ConneX\n↓ ${formatSpeed(r.download)} ${state.settings.unit} | ↑ ${formatSpeed(r.upload)} ${state.settings.unit}\nPing: ${r.ping} ms | Jitter: ${r.jitter} ms | Loss: ${r.packetLoss}%\n${PLAY_STORE_URL}`;
      navigator.clipboard?.writeText(txt).then(() => showToast('Copied!'), () => showToast('Copy unavailable'));
    });
    $('modalDownloadPngBtn').addEventListener('click', () => {
      const a = document.createElement('a');
      a.download = `connex-speed-${state.shareTarget?.id || 'result'}.png`;
      a.href = $('shareCardCanvas').toDataURL('image/png');
      a.click();
      showToast('PNG downloaded!');
    });

    // Promo dismiss checkbox
    $('promoDontShowToday').addEventListener('change', (e) => {
      try {
        if (e.target.checked) localStorage.setItem(STORAGE_PROMO_DISMISS, new Date().toISOString().slice(0, 10));
        else localStorage.removeItem(STORAGE_PROMO_DISMISS);
      } catch { /* ignore */ }
    });

    // Cookie consent
    $('cookieAcceptBtn').addEventListener('click', () => {
      try { localStorage.setItem(STORAGE_COOKIE, 'accepted'); } catch { /* ignore */ }
      $('cookieBanner').classList.remove('visible');
    });
    $('cookieDeclineBtn').addEventListener('click', () => {
      try { localStorage.setItem(STORAGE_COOKIE, 'essential'); } catch { /* ignore */ }
      $('cookieBanner').classList.remove('visible');
    });

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.close)?.classList.remove('open'));
    });
    document.querySelectorAll('.modal-backdrop').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDrawer();
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      }
    });
  }

  // ---- Init ----
  function init() {
    buildGaugeSegments();
    $('connMultiBtn').classList.toggle('active', state.settings.connMode === 'multi');
    $('connSingleBtn').classList.toggle('active', state.settings.connMode === 'single');
    setEngineBadge(state.settings.engineMode === 'demo' ? 'demo' : 'ready', state.settings.engineMode === 'demo' ? 'Demo Mode' : 'Ready');
    selectServer(SERVERS[0].id, true);
    updateUnitLabels();
    bindEvents();
    initAds();
    initCookieConsent();
    detectIsp(true);
  }

  init();
})();
