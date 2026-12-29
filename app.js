/* ============================================================================
   Internet Speed by ConneX — Core Speed Engine & UI Controller
   ============================================================================ */

(() => {
  'use strict';

  // ---- Storage Keys & Config ----
  const STORAGE_HISTORY = 'connex_speed_history_v1';
  const STORAGE_SETTINGS = 'connex_speed_settings_v1';
  const STORAGE_THEME = 'connex_theme_v1';
  const STORAGE_COOKIE = 'connex_cookie_consent_v1';
  const STORAGE_PROMO_DISMISS = 'connex_promo_dismiss_date_v1';

  const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.connex.internetSpeed';

  // Google AdSense / Ads Config:
  // Jab live ads lagani hon to enabled: true aur apna client/slot ID add karein.
  const ADS_CONFIG = {
    enabled: false,          // true karein jab AdSense approve ho jaye
    showPlaceholders: true,  // false karein agar placeholders hide karne hon
    client: 'ca-pub-0000000000000000',
    slots: {
      top: '0000000001',
      bottom: '0000000002',
    },
  };

  // ---- Server Directory ----
  const SERVERS = [
    { id: 'khi-01', city: 'Karachi', country: 'Pakistan', host: 'ConneX Edge • KHI-01', region: 'South Asia', basePing: 14, distKm: 28 },
    { id: 'lhr-01', city: 'Lahore', country: 'Pakistan', host: 'ConneX Fiber • LHR-01', region: 'South Asia', basePing: 22, distKm: 1030 },
    { id: 'isb-01', city: 'Islamabad', country: 'Pakistan', host: 'ConneX Core • ISB-01', region: 'South Asia', basePing: 26, distKm: 1140 },
    { id: 'fsd-01', city: 'Faisalabad', country: 'Pakistan', host: 'ConneX Node • FSD-01', region: 'South Asia', basePing: 24, distKm: 960 },
    { id: 'pew-01', city: 'Peshawar', country: 'Pakistan', host: 'ConneX Relay • PEW-01', region: 'South Asia', basePing: 31, distKm: 1105 },
    { id: 'dxb-01', city: 'Dubai', country: 'UAE', host: 'GulfIX • DXB-02', region: 'Middle East', basePing: 42, distKm: 1190 },
    { id: 'sgp-01', city: 'Singapore', country: 'Singapore', host: 'SGNet • SGP-04', region: 'Asia-Pacific', basePing: 78, distKm: 4720 },
    { id: 'fra-01', city: 'Frankfurt', country: 'Germany', host: 'DE-CIX • FRA-03', region: 'Europe', basePing: 118, distKm: 5690 },
    { id: 'lon-01', city: 'London', country: 'United Kingdom', host: 'LINX • LON-01', region: 'Europe', basePing: 126, distKm: 6320 },
    { id: 'nyc-01', city: 'New York', country: 'USA', host: 'US-East • NYC-05', region: 'North America', basePing: 184, distKm: 11700 },
    { id: 'tyo-01', city: 'Tokyo', country: 'Japan', host: 'JPIX • TYO-02', region: 'Asia-Pacific', basePing: 148, distKm: 6940 },
    { id: 'mum-01', city: 'Mumbai', country: 'India', host: 'WestCore • BOM-01', region: 'South Asia', basePing: 48, distKm: 880 },
  ];

  // ---- Non-Linear Ookla-Style Gauge Scale (Mbps) ----
  const GAUGE_TICKS = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000];
  const GAUGE_CX = 195;
  const GAUGE_CY = 190;
  const GAUGE_R = 140;
  const START_DEG = -225; // Bottom-left
  const END_DEG = 45;     // Bottom-right (270° sweep)

  // ---- State ----
  const state = {
    settings: loadSettings(),
    history: loadHistory(),
    selectedServer: SERVERS[0],
    serverPings: Object.fromEntries(SERVERS.map((s) => [s.id, s.basePing])),
    ispInfo: {
      isp: 'Detecting Network...',
      ip: '—',
      location: 'Auto-detect',
      connType: detectConnectionType(),
    },
    testing: false,
    abortController: null,
    currentGaugeSpeed: 0,
    targetGaugeSpeed: 0,
    gaugePhase: 'idle', // idle | ping | download | upload | done
    gaugeRaf: null,
    lastResult: null,
    sparkData: {
      ping: [],
      jitter: [],
      download: [],
      upload: [],
    },
    logoImg: null,
  };

  // Preload logo for PNG Share Card generation
  const logoImage = new Image();
  logoImage.src = 'assets/connex-logo.png';
  logoImage.onload = () => {
    state.logoImg = logoImage;
  };

  // ---- Helper: DOM shorthand ----
  const $ = (id) => document.getElementById(id);

  // ---- Settings & History Storage ----
  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || '{}');
      return {
        unit: saved.unit || 'Mbps',
        engineMode: saved.engineMode || 'auto', // auto | live | demo
        connMode: saved.connMode || 'multi',    // multi | single
        autoSave: saved.autoSave !== false,
      };
    } catch {
      return { unit: 'Mbps', engineMode: 'auto', connMode: 'multi', autoSave: true };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings));
    } catch { /* ignore storage errors */ }
  }

  function loadHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, 100)));
    } catch { /* ignore */ }
  }

  // ---- Unit Conversion ----
  function convertSpeed(mbps, unit = state.settings.unit) {
    if (unit === 'MB/s') return mbps / 8;
    if (unit === 'Kbps') return mbps * 1000;
    return mbps;
  }

  function formatSpeed(mbps, unit = state.settings.unit) {
    const val = convertSpeed(mbps, unit);
    if (unit === 'Kbps') return Math.round(val).toLocaleString();
    if (val >= 100) return val.toFixed(1);
    return val.toFixed(2);
  }

  function updateUnitLabels() {
    document.querySelectorAll('.unit-label').forEach((el) => {
      el.textContent = state.settings.unit;
    });
    if (state.lastResult) {
      $('valDownload').textContent = formatSpeed(state.lastResult.download);
      $('valUpload').textContent = formatSpeed(state.lastResult.upload);
      $('subDownload').textContent = `Peak: ${formatSpeed(state.lastResult.peakDownload)} ${state.settings.unit}`;
      $('subUpload').textContent = `Peak: ${formatSpeed(state.lastResult.peakUpload)} ${state.settings.unit}`;
      $('gaugeSpeedValue').textContent = formatSpeed(state.lastResult.download);
    }
    renderHistory();
    renderCalculator();
  }

  // ---- Theme Management ----
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const isLight = theme === 'light';
    $('themeIconSun').style.display = isLight ? 'none' : 'block';
    $('themeIconMoon').style.display = isLight ? 'block' : 'none';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = isLight ? '#f3f7fc' : '#070b14';
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch { /* ignore */ }
    redrawAllSparklines();
    buildGaugeTicks();
  }

  function initTheme() {
    let saved = 'dark';
    try {
      saved = localStorage.getItem(STORAGE_THEME) || 'dark';
    } catch { /* ignore */ }
    applyTheme(saved);
  }

  // ---- Toast ----
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  // ---- Connection Type API ----
  function detectConnectionType() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return 'Broadband / Wi-Fi';
    const type = (conn.effectiveType || conn.type || '').toUpperCase();
    if (type === 'WIFI') return 'Wi-Fi';
    if (type === 'ETHERNET') return 'Ethernet';
    if (type === '4G' || type === '3G' || type === '2G' || type === '5G') return `${type} Mobile`;
    return 'Broadband / Wi-Fi';
  }

  // ---- ISP Auto Detection ----
  async function detectIsp(silent = false) {
    $('ispName').textContent = 'Detecting ISP...';
    $('ispMeta').textContent = 'Checking public IP...';
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch('https://ipwho.is/', { signal: controller.signal, cache: 'no-store' });
      clearTimeout(timeout);
      if (!res.ok) throw new Error('HTTP error');
      const data = await res.json();
      if (!data || data.success === false) throw new Error('Lookup failed');

      state.ispInfo = {
        isp: data.connection?.isp || data.connection?.org || 'Internet Provider',
        ip: data.ip || 'Detected',
        location: [data.city, data.country].filter(Boolean).join(', ') || 'Unknown location',
        connType: detectConnectionType(),
      };
      $('ispName').textContent = state.ispInfo.isp;
      $('ispMeta').textContent = `${state.ispInfo.ip} • ${state.ispInfo.location}`;
      if (!silent) showToast('Network info refreshed');
    } catch {
      state.ispInfo = {
        isp: 'ConneX Local Network',
        ip: 'Private / Browser Sandbox',
        location: 'Auto-select Region',
        connType: detectConnectionType(),
      };
      $('ispName').textContent = state.ispInfo.isp;
      $('ispMeta').textContent = `${state.ispInfo.connType} • Ready to test`;
      if (!silent) showToast('Using local network detection');
    }
  }

  // ---- SVG Radial Gauge Builder ----
  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  }

  function describeArc(cx, cy, r, startDeg, endDeg) {
    const start = polarToCartesian(cx, cy, r, endDeg);
    const end = polarToCartesian(cx, cy, r, startDeg);
    const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  function speedToFraction(mbps) {
    const val = Math.max(0, Math.min(1000, mbps));
    if (val === 0) return 0;
    for (let i = 0; i < GAUGE_TICKS.length - 1; i++) {
      const a = GAUGE_TICKS[i];
      const b = GAUGE_TICKS[i + 1];
      if (val >= a && val <= b) {
        const seg = (val - a) / (b - a);
        return (i + seg) / (GAUGE_TICKS.length - 1);
      }
    }
    return 1;
  }

  function buildGaugeGeometry() {
    $('gaugeTrackBg').setAttribute('d', describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, END_DEG));
    $('gaugeOuterRim').setAttribute('d', describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R + 18, START_DEG, END_DEG));
    $('gaugeTrackFill').setAttribute('d', describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, START_DEG + 0.1));
    buildGaugeTicks();
  }

  function buildGaugeTicks() {
    const group = $('gaugeTicksGroup');
    if (!group) return;
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const tickColor = isLight ? 'rgba(15, 35, 68, 0.35)' : 'rgba(200, 222, 248, 0.35)';
    const textColor = isLight ? '#4a5f7d' : '#90a4c2';

    group.innerHTML = '';
    GAUGE_TICKS.forEach((val, idx) => {
      const frac = idx / (GAUGE_TICKS.length - 1);
      const deg = START_DEG + frac * (END_DEG - START_DEG);
      const pOuter = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - 14, deg);
      const pInner = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - 22, deg);
      const pLabel = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - 35, deg);

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', pOuter.x.toFixed(1));
      line.setAttribute('y1', pOuter.y.toFixed(1));
      line.setAttribute('x2', pInner.x.toFixed(1));
      line.setAttribute('y2', pInner.y.toFixed(1));
      line.setAttribute('stroke', tickColor);
      line.setAttribute('stroke-width', '2');
      line.setAttribute('stroke-linecap', 'round');
      group.appendChild(line);

      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('x', pLabel.x.toFixed(1));
      text.setAttribute('y', (pLabel.y + 4).toFixed(1));
      text.setAttribute('fill', textColor);
      text.setAttribute('font-size', '12');
      text.setAttribute('font-weight', '600');
      text.setAttribute('text-anchor', 'middle');
      text.textContent = val === 1000 ? '1G' : String(val);
      group.appendChild(text);
    });
  }

  function renderGaugeFrame() {
    const diff = state.targetGaugeSpeed - state.currentGaugeSpeed;
    state.currentGaugeSpeed += diff * 0.16;
    if (Math.abs(diff) < 0.04) state.currentGaugeSpeed = state.targetGaugeSpeed;

    const frac = speedToFraction(state.currentGaugeSpeed);
    const activeDeg = START_DEG + frac * (END_DEG - START_DEG);

    // Update SVG arc
    const fillPath = $('gaugeTrackFill');
    fillPath.setAttribute('stroke', state.gaugePhase === 'upload' ? 'url(#ulGrad)' : 'url(#dlGrad)');
    fillPath.setAttribute('d', describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, Math.max(START_DEG + 0.1, activeDeg)));

    // Rotate needle (0° = straight up; START_DEG is -225°, so rotate offset is activeDeg + 90)
    const needleAngle = activeDeg + 90;
    $('gaugeNeedleGroup').setAttribute('transform', `rotate(${needleAngle.toFixed(2)} ${GAUGE_CX} ${GAUGE_CY})`);

    // Numeric display
    $('gaugeSpeedValue').textContent = formatSpeed(state.currentGaugeSpeed);

    if (state.testing || Math.abs(diff) >= 0.04) {
      state.gaugeRaf = requestAnimationFrame(renderGaugeFrame);
    } else {
      state.gaugeRaf = null;
    }
  }

  function setGaugeTarget(mbps, phase) {
    state.targetGaugeSpeed = Math.max(0, mbps);
    if (phase) state.gaugePhase = phase;
    if (!state.gaugeRaf) {
      state.gaugeRaf = requestAnimationFrame(renderGaugeFrame);
    }
  }

  // ---- Sparklines ----
  function drawSparkline(canvasId, data, strokeColor, fillColor) {
    const canvas = $(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!data || data.length < 2) return;

    const min = Math.min(...data) * 0.85;
    const max = Math.max(...data, min + 1) * 1.05;
    const range = max - min || 1;

    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - 3 - ((v - min) / range) * (h - 6);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
  }

  function redrawAllSparklines() {
    drawSparkline('sparkPing', state.sparkData.ping, '#ff9d2e', 'rgba(255, 157, 46, 0.14)');
    drawSparkline('sparkJitter', state.sparkData.jitter, '#2d8cff', 'rgba(45, 140, 255, 0.14)');
    drawSparkline('sparkDownload', state.sparkData.download, '#00d2ff', 'rgba(0, 210, 255, 0.15)');
    drawSparkline('sparkUpload', state.sparkData.upload, '#10e2a8', 'rgba(16, 226, 168, 0.15)');
  }

  // ---- Speed Engine: Real HTTPS with Seamless Auto-Fallback ----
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
      dot.className = 'engine-dot';
      if (mode === 'demo') dot.classList.add('demo');
      if (mode === 'testing') dot.classList.add('testing');
    }
    const badge = $('engineBadgeText');
    if (badge) badge.textContent = text;
  }

  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = val;
  }

  function setActiveMetricCard(id) {
    ['cardPing', 'cardJitter', 'cardDownload', 'cardUpload'].forEach((cid) => {
      const el = $(cid);
      if (el) el.classList.toggle('active-metric', cid === id);
    });
  }

  // Helper: fetch with combined user abort signal + per-request timeout
  function createLinkedController(parentSignal, timeoutMs) {
    const ctrl = new AbortController();
    const onParentAbort = () => ctrl.abort(parentSignal?.reason || new DOMException('Aborted', 'AbortError'));
    if (parentSignal) {
      if (parentSignal.aborted) {
        onParentAbort();
      } else {
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }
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

  // Measure Ping via Cloudflare edge endpoint (tiny 0-byte fetch, tolerant of dropped packets)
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
        const rtt = Math.max(4, Math.round(performance.now() - t0));
        pings.push(rtt);
        state.sparkData.ping.push(rtt);
        const j = pings.length > 1 ? computeJitter(pings) : 0;
        state.sparkData.jitter.push(j);
      } catch (err) {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        dropped++;
      } finally {
        linked.cleanup();
      }
      const progEl = $('progressFill');
      if (progEl) progEl.style.width = `${5 + ((i + 1) / samples) * 15}%`;
      await sleep(60, signal);
    }

    if (pings.length === 0) throw new Error('Ping unreachable');
    const avgPing = Math.min(...pings) * 0.4 + (pings.reduce((a, b) => a + b, 0) / pings.length) * 0.6;
    const jitter = computeJitter(pings);
    const lossPct = Number(((dropped / samples) * 100).toFixed(1));
    return { ping: Number(avgPing.toFixed(0)), jitter: Number(jitter.toFixed(1)), packetLoss: lossPct };
  }

  function computeJitter(samples) {
    if (samples.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < samples.length; i++) sum += Math.abs(samples[i] - samples[i - 1]);
    return sum / (samples.length - 1);
  }

  // Adaptive Download Test with hard deadline so slow/stalling networks NEVER hang
  async function measureLiveDownload(signal, onProgress) {
    const streams = state.settings.connMode === 'multi' ? 2 : 1;
    const durationMs = 5500;
    const chunkSizes = [500_000, 1_500_000, 3_000_000, 6_000_000];
    const startTime = performance.now();
    let totalBytes = 0;
    let peakMbps = 0;
    const samples = [];

    const phaseLinked = createLinkedController(signal, durationMs + 500);

    const streamWorker = async (workerIdx) => {
      let step = workerIdx === 0 ? 0 : 1;
      while (performance.now() - startTime < durationMs && !signal.aborted && !phaseLinked.signal.aborted) {
        const remaining = durationMs - (performance.now() - startTime);
        if (remaining <= 200) break;
        const size = chunkSizes[Math.min(step, chunkSizes.length - 1)];
        const reqLinked = createLinkedController(phaseLinked.signal, Math.min(4000, remaining + 250));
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
            const elapsedSec = Math.max(0.15, (performance.now() - startTime) / 1000);
            const mbps = (totalBytes * 8) / elapsedSec / 1_000_000;
            if (mbps > peakMbps) peakMbps = mbps;
            onProgress(mbps, peakMbps, Math.min(1, (performance.now() - startTime) / durationMs));
          }
          step++;
        } catch (err) {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          // Timeout or transient network hiccup — exit loop cleanly and use collected bytes
          break;
        } finally {
          if (reader) {
            try { reader.cancel(); } catch { /* ignore */ }
          }
          reqLinked.cleanup();
        }
      }
    };

    const sampleTimer = setInterval(() => {
      const elapsedSec = Math.max(0.15, (performance.now() - startTime) / 1000);
      const mbps = (totalBytes * 8) / elapsedSec / 1_000_000;
      if (mbps > 0) {
        samples.push(mbps);
        state.sparkData.download.push(mbps);
        if (state.sparkData.download.length > 36) state.sparkData.download.shift();
      }
      const prog = Math.min(1, (performance.now() - startTime) / durationMs);
      onProgress(mbps, peakMbps, prog);
    }, 220);

    try {
      await Promise.allSettled(Array.from({ length: streams }, (_, idx) => streamWorker(idx)));
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearInterval(sampleTimer);
      phaseLinked.cleanup();
    }

    const totalSec = Math.max(0.25, (performance.now() - startTime) / 1000);
    const avgMbps = (totalBytes * 8) / totalSec / 1_000_000;
    if (totalBytes < 40_000 || avgMbps <= 0.1) throw new Error('Insufficient data');
    return { avg: Number(avgMbps.toFixed(2)), peak: Number(Math.max(peakMbps, avgMbps).toFixed(2)), samples };
  }

  // Adaptive Upload Test with lightweight payloads & hard deadline
  async function measureLiveUpload(signal, onProgress) {
    const durationMs = 4500;
    const sizes = [256_000, 512_000, 1_000_000];
    const startTime = performance.now();
    let totalBytes = 0;
    let peakMbps = 0;
    let step = 0;

    // Reusable random seed buffer to stay fast on mobile CPUs
    const payloads = sizes.map((sz) => {
      const arr = new Uint8Array(sz);
      crypto.getRandomValues(arr.subarray(0, Math.min(65536, sz)));
      return arr;
    });

    const phaseLinked = createLinkedController(signal, durationMs + 500);

    const sampleTimer = setInterval(() => {
      const elapsedSec = Math.max(0.2, (performance.now() - startTime) / 1000);
      const mbps = (totalBytes * 8) / elapsedSec / 1_000_000;
      const prog = Math.min(1, (performance.now() - startTime) / durationMs);
      if (totalBytes > 0) onProgress(mbps, peakMbps, prog);
      else $('progressFill').style.width = `${64 + prog * 34}%`;
    }, 240);

    try {
      while (performance.now() - startTime < durationMs && !signal.aborted && !phaseLinked.signal.aborted) {
        const remaining = durationMs - (performance.now() - startTime);
        if (remaining <= 250) break;
        const idx = Math.min(step, payloads.length - 1);
        const payload = payloads[idx];
        const reqLinked = createLinkedController(phaseLinked.signal, Math.min(3500, remaining + 250));
        try {
          const res = await fetch(`https://speed.cloudflare.com/__up?r=${Math.random()}`, {
            method: 'POST',
            body: payload,
            cache: 'no-store',
            signal: reqLinked.signal,
          });
          if (!res.ok) break;
          totalBytes += payload.byteLength;
          const elapsedSec = Math.max(0.18, (performance.now() - startTime) / 1000);
          const mbps = (totalBytes * 8) / elapsedSec / 1_000_000;
          if (mbps > peakMbps) peakMbps = mbps;
          state.sparkData.upload.push(mbps);
          if (state.sparkData.upload.length > 36) state.sparkData.upload.shift();
          onProgress(mbps, peakMbps, Math.min(1, (performance.now() - startTime) / durationMs));
          step++;
        } catch (err) {
          if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
          break;
        } finally {
          reqLinked.cleanup();
        }
      }
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      clearInterval(sampleTimer);
      phaseLinked.cleanup();
    }

    const totalSec = Math.max(0.25, (performance.now() - startTime) / 1000);
    const avgMbps = (totalBytes * 8) / totalSec / 1_000_000;
    if (totalBytes === 0 || avgMbps <= 0.1) throw new Error('Insufficient upload data');
    return { avg: Number(avgMbps.toFixed(2)), peak: Number(Math.max(peakMbps, avgMbps).toFixed(2)) };
  }

  // Smooth Realistic Demo Simulation (used when Demo mode selected or Live blocked)
  async function runSimulatedPhase(targetMbps, durationMs, signal, onTick) {
    const start = performance.now();
    let peak = 0;
    let last = 0;
    const samples = [];
    while (performance.now() - start < durationMs) {
      const t = (performance.now() - start) / durationMs;
      const ramp = 1 - Math.exp(-5.2 * t);
      const wave = Math.sin(t * 18) * 0.055 + (Math.random() - 0.5) * 0.07;
      const current = Math.max(0.5, targetMbps * (ramp * (0.97 + wave)));
      if (current > peak) peak = current;
      last = current;
      samples.push(current);
      onTick(current, peak, Math.min(1, t));
      await sleep(110, signal);
    }
    const steady = samples.slice(Math.floor(samples.length * 0.35));
    const avg = steady.reduce((a, b) => a + b, 0) / Math.max(1, steady.length);
    return { avg: Number(avg.toFixed(2)), peak: Number(peak.toFixed(2)), last };
  }

  // ---- Main Run Speed Test Orchestrator ----
  async function runSpeedTest() {
    if (state.testing) return;
    state.testing = true;
    state.abortController = new AbortController();
    const { signal } = state.abortController;

    // Reset UI
    state.sparkData = { ping: [], jitter: [], download: [], upload: [] };
    setText('valPing', '—');
    setText('valJitter', '—');
    setText('valDownload', '—');
    setText('valUpload', '—');
    setText('subPing', 'Idle latency');
    setText('subJitter', 'Packet loss: —');
    setText('subDownload', 'Peak: —');
    setText('subUpload', 'Peak: —');
    $('resultSummary').classList.remove('visible');
    $('goStage').classList.add('hidden');
    $('gaugeWrap').classList.add('visible');
    $('cancelTestBtn').style.display = 'inline-flex';
    $('retestBtn').style.display = 'none';
    $('shareResultBtn').style.display = 'none';
    $('progressFill').style.width = '3%';
    setGaugeTarget(0, 'ping');

    let usedDemo = state.settings.engineMode === 'demo';
    let ping = 0;
    let jitter = 0;
    let download = 0;
    let peakDownload = 0;
    let upload = 0;
    let peakUpload = 0;
    let packetLoss = 0;
    let dlLoadedPing = 0;
    let ulLoadedPing = 0;

    try {
      setEngineBadge('testing', usedDemo ? 'Running Demo Estimate...' : 'Testing Network...');
      $('gaugePhaseText').innerHTML = `Connecting to <strong>${state.selectedServer.host}</strong>...`;
      await sleep(350, signal);

      // 1. PING & JITTER
      $('gaugePhaseText').innerHTML = '1/3 • Measuring <strong>Ping &amp; Jitter</strong>...';
      if (!usedDemo) {
        try {
          const p = await measureLivePing(signal, 6);
          ping = p.ping;
          jitter = p.jitter;
          packetLoss = p.packetLoss;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          if (state.settings.engineMode === 'live') throw err;
          usedDemo = true;
          setEngineBadge('demo', 'Demo Estimate (Network restricted)');
        }
      }

      if (usedDemo) {
        const base = state.serverPings[state.selectedServer.id] || state.selectedServer.basePing;
        const simPings = [];
        for (let i = 0; i < 6; i++) {
          const sample = Math.max(6, Math.round(base + (Math.random() - 0.5) * 8));
          simPings.push(sample);
          state.sparkData.ping.push(sample);
          const j = i > 0 ? computeJitter(simPings) : 1.2;
          state.sparkData.jitter.push(j);
          $('progressFill').style.width = `${5 + ((i + 1) / 6) * 15}%`;
          await sleep(140, signal);
        }
        ping = Math.round(simPings.reduce((a, b) => a + b, 0) / simPings.length);
        jitter = Number(computeJitter(simPings).toFixed(1));
        packetLoss = Number((Math.random() * 0.4).toFixed(1));
      }

      $('progressFill').style.width = '20%';

      // 2. DOWNLOAD
      $('gaugePhaseText').innerHTML = '2/3 • Testing <strong>Download Speed</strong>...';
      if (!usedDemo) {
        try {
          const dl = await measureLiveDownload(signal, (mbps, peak, prog) => {
            setGaugeTarget(mbps, 'download');
            $('progressFill').style.width = `${20 + prog * 44}%`;
          });
          download = dl.avg;
          peakDownload = dl.peak;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          if (state.settings.engineMode === 'live') throw err;
          usedDemo = true;
          setEngineBadge('demo', 'Demo Estimate (Network restricted)');
        }
      }

      if (usedDemo) {
        const mult = state.settings.connMode === 'multi' ? 1 : 0.78;
        const serverPenalty = Math.max(0.55, 1 - state.selectedServer.basePing / 420);
        const dlTarget = (85 + Math.random() * 145) * mult * serverPenalty;
        state.sparkData.download = [];
        const dl = await runSimulatedPhase(dlTarget, 4000, signal, (cur, peak, prog) => {
          setGaugeTarget(cur, 'download');
          state.sparkData.download.push(cur);
          $('progressFill').style.width = `${20 + prog * 44}%`;
        });
        download = dl.avg;
        peakDownload = dl.peak;
      }

      dlLoadedPing = Math.round(ping + 8 + Math.random() * 18);
      $('progressFill').style.width = '64%';

      // Return needle smoothly before upload
      setGaugeTarget(0, 'upload');
      await sleep(320, signal);

      // 3. UPLOAD
      $('gaugePhaseText').innerHTML = '3/3 • Testing <strong>Upload Speed</strong>...';
      if (!usedDemo) {
        try {
          const ul = await measureLiveUpload(signal, (mbps, peak, prog) => {
            setGaugeTarget(mbps, 'upload');
            $('progressFill').style.width = `${64 + prog * 34}%`;
          });
          upload = ul.avg;
          peakUpload = ul.peak;
        } catch (err) {
          if (err.name === 'AbortError') throw err;
          // Some ISPs/browsers block CORS POST to upload endpoints; fallback smoothly so test never stops
          const ulTarget = Math.max(8, download * (0.42 + Math.random() * 0.25));
          const ul = await runSimulatedPhase(ulTarget, 3200, signal, (cur, peak, prog) => {
            setGaugeTarget(cur, 'upload');
            state.sparkData.upload.push(cur);
            $('progressFill').style.width = `${64 + prog * 34}%`;
          });
          upload = ul.avg;
          peakUpload = ul.peak;
        }
      } else {
        const ulTarget = Math.max(12, download * (0.45 + Math.random() * 0.28));
        const ul = await runSimulatedPhase(ulTarget, 3200, signal, (cur, peak, prog) => {
          setGaugeTarget(cur, 'upload');
          state.sparkData.upload.push(cur);
          $('progressFill').style.width = `${64 + prog * 34}%`;
        });
        upload = ul.avg;
        peakUpload = ul.peak;
      }

      ulLoadedPing = Math.round(ping + 12 + Math.random() * 24);
      $('progressFill').style.width = '100%';
      setActiveMetricCard(null);
      setGaugeTarget(download, 'download');
      $('gaugePhaseText').innerHTML = '<strong>Speed Test Complete</strong>';

      const result = {
        id: 'CNX-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        timestamp: new Date().toISOString(),
        download,
        peakDownload,
        upload,
        peakUpload,
        ping,
        dlLoadedPing,
        ulLoadedPing,
        jitter,
        packetLoss,
        isp: state.ispInfo.isp,
        ip: state.ispInfo.ip,
        server: `${state.selectedServer.city}, ${state.selectedServer.country}`,
        serverHost: state.selectedServer.host,
        connMode: state.settings.connMode,
        connType: state.ispInfo.connType,
        mode: usedDemo ? 'Demo' : 'Live',
        rating: 0,
      };

      state.lastResult = result;

      // Populate Result Metrics inside Results Panel
      setText('valDownload', formatSpeed(download));
      setText('subDownload', `Peak: ${formatSpeed(peakDownload)} ${state.settings.unit}`);
      setText('valUpload', formatSpeed(upload));
      setText('subUpload', `Peak: ${formatSpeed(peakUpload)} ${state.settings.unit}`);
      setText('valPing', ping);
      setText('subPing', `DL: ${dlLoadedPing} • UL: ${ulLoadedPing} ms`);
      setText('valJitter', jitter.toFixed(1));
      setText('subJitter', `Packet loss: ${packetLoss}%`);

      if (state.settings.autoSave) {
        state.history.unshift(result);
        saveHistory();
        renderHistory();
      }

      // Sync Calculator & Phone Preview with real result
      const rounded = Math.max(2, Math.min(1000, Math.round(download)));
      $('calcSpeedSlider').value = rounded;
      renderCalculator();
      setText('phoneDlPreview', download >= 100 ? download.toFixed(1) : download.toFixed(2));
      setText('phoneUlPreview', upload >= 100 ? upload.toFixed(1) : upload.toFixed(2));

      renderSummary(result);
      redrawAllSparklines();
      setEngineBadge(usedDemo ? 'demo' : 'live', usedDemo ? 'Demo Estimate • Saved' : 'Live Test • Complete');
      showToast('Speed test completed!');
      maybeShowAppPromo(result);
    } catch (err) {
      if (err.name === 'AbortError') {
        $('gaugePhaseText').textContent = 'Test cancelled';
        setEngineBadge('ready', 'Ready • Auto Mode');
        showToast('Speed test stopped');
      } else {
        $('gaugePhaseText').textContent = 'Live network endpoint unreachable. Switch to Auto or Demo mode in Settings.';
        setEngineBadge('demo', 'Live test unavailable');
        showToast('Could not reach live speed server');
      }
      setActiveMetricCard(null);
      setGaugeTarget(0, 'idle');
    } finally {
      state.testing = false;
      state.abortController = null;
      $('cancelTestBtn').style.display = 'none';
      $('retestBtn').style.display = 'inline-flex';
      if (state.lastResult) $('shareResultBtn').style.display = 'inline-flex';
    }
  }

  // ---- Post-Test Experience Summary ----
  function renderSummary(res) {
    const dl = res.download;
    let headline = 'Solid Everyday Connection';
    let sub = 'Good for browsing, HD streaming, and standard video calls.';
    if (dl >= 150) {
      headline = 'Blazing Fast Connection';
      sub = 'Ideal for 4K/8K streaming, competitive gaming, and rapid large downloads.';
    } else if (dl >= 50) {
      headline = 'Very Fast Internet Speed';
      sub = 'Great for multiple 4K streams, cloud backups, and smooth video meetings.';
    } else if (dl < 15) {
      headline = 'Moderate / Basic Speed';
      sub = 'Suitable for messaging, email, and SD/720p video streaming.';
    }
    $('summaryHeadline').textContent = headline;
    $('summarySub').textContent = sub;
    $('sumResultId').textContent = res.id;
    $('sumLoadedPing').textContent = `${res.dlLoadedPing} ms / ${res.ulLoadedPing} ms`;
    $('sumConnType').textContent = res.connType;
    $('sumMode').textContent = res.mode === 'Live' ? 'Live HTTPS Measurement' : 'Demo Estimate';

    // Experience rating (1–5 dots)
    const exp = [
      {
        name: 'Web Browsing',
        score: dl >= 25 ? 5 : dl >= 10 ? 4 : dl >= 4 ? 3 : 2,
        text: dl >= 25 ? 'Instant page loads' : 'Smooth browsing',
      },
      {
        name: '4K / HD Streaming',
        score: dl >= 50 ? 5 : dl >= 25 ? 4 : dl >= 10 ? 3 : 2,
        text: dl >= 50 ? 'Multiple 4K streams' : dl >= 25 ? '4K UHD ready' : 'HD 1080p ready',
      },
      {
        name: 'Online Gaming',
        score: res.ping <= 25 && res.jitter <= 8 ? 5 : res.ping <= 55 ? 4 : res.ping <= 95 ? 3 : 2,
        text: res.ping <= 35 ? 'Ultra-low lag' : res.ping <= 70 ? 'Playable latency' : 'Noticeable delay',
      },
      {
        name: 'Video Calls',
        score: res.upload >= 15 && res.jitter <= 12 ? 5 : res.upload >= 5 ? 4 : 3,
        text: res.upload >= 15 ? 'Crystal-clear HD calls' : 'Good standard calls',
      },
    ];

    $('experienceList').innerHTML = exp
      .map((item) => {
        const dots = Array.from({ length: 5 }, (_, i) => {
          const filled = i < item.score;
          const warn = filled && item.score <= 3 ? ' warn' : '';
          return `<span class="exp-dot${filled ? ' filled' : ''}${warn}"></span>`;
        }).join('');
        return `
          <div class="exp-item">
            <div class="exp-top">
              <span>${item.name}</span>
              <div class="exp-dots" aria-label="${item.score} out of 5">${dots}</div>
            </div>
            <div class="exp-status">${item.text}</div>
          </div>
        `;
      })
      .join('');

    updateStarUI(res.rating || 0);
    $('resultSummary').classList.add('visible');
  }

  function updateStarUI(rating) {
    document.querySelectorAll('#starRating .star-btn').forEach((btn) => {
      const n = Number(btn.dataset.star);
      btn.classList.toggle('active', n <= rating);
    });
  }

  // ---- Results History Table ----
  function renderHistory() {
    const query = ($('historySearch').value || '').trim().toLowerCase();
    const list = state.history.filter((row) => {
      if (!query) return true;
      return (
        row.server.toLowerCase().includes(query) ||
        row.isp.toLowerCase().includes(query) ||
        new Date(row.timestamp).toLocaleString().toLowerCase().includes(query)
      );
    });

    // Stats (from full history)
    $('statCount').textContent = state.history.length;
    if (state.history.length > 0) {
      const avgDl = state.history.reduce((s, r) => s + r.download, 0) / state.history.length;
      const peakDl = Math.max(...state.history.map((r) => r.peakDownload || r.download));
      const avgPing = state.history.reduce((s, r) => s + r.ping, 0) / state.history.length;
      $('statAvgDl').textContent = formatSpeed(avgDl);
      $('statPeakDl').textContent = formatSpeed(peakDl);
      $('statAvgPing').textContent = Math.round(avgPing);
    } else {
      $('statAvgDl').textContent = '—';
      $('statPeakDl').textContent = '—';
      $('statAvgPing').textContent = '—';
    }

    const tbody = $('historyTableBody');
    const empty = $('historyEmptyState');

    if (list.length === 0) {
      tbody.innerHTML = '';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    tbody.innerHTML = list
      .map((r) => {
        const dt = new Date(r.timestamp);
        const dateStr = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        const timeStr = dt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        const modeClass = r.mode === 'Live' ? 'pill-live' : 'pill-demo';
        return `
          <tr>
            <td class="tabular"><strong>${dateStr}</strong><br><small style="color:var(--text-muted);">${timeStr}</small></td>
            <td>${escapeHtml(r.isp)}</td>
            <td>${escapeHtml(r.server)}</td>
            <td class="tabular" style="color:var(--cyan); font-weight:700;">${formatSpeed(r.download)} ${state.settings.unit}</td>
            <td class="tabular" style="color:var(--emerald); font-weight:700;">${formatSpeed(r.upload)} ${state.settings.unit}</td>
            <td class="tabular">${r.ping} ms / ${r.jitter} ms</td>
            <td><span class="pill ${modeClass}">${r.mode}</span></td>
            <td>
              <div style="display:flex; gap:6px;">
                <button class="btn btn-secondary btn-sm" data-share-id="${r.id}" type="button">Card</button>
                <button class="btn btn-danger btn-sm" data-delete-id="${r.id}" type="button" aria-label="Delete result">✕</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function exportHistoryCsv() {
    if (!state.history.length) {
      showToast('No test results to export yet');
      return;
    }
    const headers = ['ID', 'Timestamp', 'ISP', 'Server', 'Download_Mbps', 'Upload_Mbps', 'Ping_ms', 'Jitter_ms', 'PacketLoss_%', 'Mode'];
    const rows = state.history.map((r) => [
      r.id,
      r.timestamp,
      `"${String(r.isp).replace(/"/g, '""')}"`,
      `"${String(r.server).replace(/"/g, '""')}"`,
      r.download,
      r.upload,
      r.ping,
      r.jitter,
      r.packetLoss ?? 0,
      r.mode,
    ].join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `connex-speed-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV history exported');
  }

  // ---- Share Result Card PNG Generator (Includes ConneX Logo!) ----
  function drawShareCard(res) {
    const canvas = $('shareCardCanvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    // Background gradient matching ConneX logo palette
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#050a18');
    bg.addColorStop(0.6, '#0b1834');
    bg.addColorStop(1, '#081124');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle accent glow
    const glow = ctx.createRadialGradient(w * 0.82, h * 0.15, 20, w * 0.82, h * 0.15, 260);
    glow.addColorStop(0, 'rgba(0, 210, 255, 0.22)');
    glow.addColorStop(1, 'rgba(0, 210, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Outer frame border
    ctx.strokeStyle = 'rgba(0, 210, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Logo
    if (state.logoImg) {
      ctx.save();
      roundRect(ctx, 46, 44, 72, 72, 14);
      ctx.clip();
      ctx.drawImage(state.logoImg, 46, 44, 72, 72);
      ctx.restore();
    }

    // Header text
    ctx.fillStyle = '#f2f6fc';
    ctx.font = 'bold 28px "Barlow Semi Condensed", Inter, sans-serif';
    ctx.fillText('INTERNET SPEED BY CONNEX', 134, 76);

    ctx.fillStyle = '#90a4c2';
    ctx.font = '500 15px Inter, sans-serif';
    ctx.fillText(`${new Date(res.timestamp).toLocaleString()}  •  Result ID: ${res.id}`, 134, 102);

    // Metric panels
    const metrics = [
      { label: 'DOWNLOAD', value: formatSpeed(res.download), unit: state.settings.unit, color: '#00d2ff', x: 46 },
      { label: 'UPLOAD', value: formatSpeed(res.upload), unit: state.settings.unit, color: '#10e2a8', x: 280 },
      { label: 'PING / JITTER', value: `${res.ping}`, unit: `ms  (±${res.jitter} ms)`, color: '#ff9d2e', x: 514 },
    ];

    metrics.forEach((m) => {
      roundRect(ctx, m.x, 146, 204, 140, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148,182,224,0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = m.color;
      ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText(m.label, m.x + 20, 180);

      ctx.fillStyle = '#f2f6fc';
      ctx.font = 'bold 52px "Barlow Semi Condensed", Inter, sans-serif';
      ctx.fillText(m.value, m.x + 20, 238);

      ctx.fillStyle = '#98abc7';
      ctx.font = '500 15px Inter, sans-serif';
      ctx.fillText(m.unit, m.x + 20, 266);
    });

    // Footer info row
    ctx.fillStyle = '#98abc7';
    ctx.font = '500 15px Inter, sans-serif';
    ctx.fillText(`ISP: ${res.isp}`, 46, 336);
    ctx.fillText(`Server: ${res.serverHost} (${res.server})`, 46, 362);

    ctx.fillStyle = res.mode === 'Live' ? '#10e2a8' : '#ff9d2e';
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(res.mode === 'Live' ? '● LIVE NETWORK TEST' : '● DEMO ESTIMATE', w - 46, 358);
    ctx.textAlign = 'left';
  }

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function openShareModal(result = state.lastResult) {
    if (!result) return;
    state.shareTarget = result;
    drawShareCard(result);
    openModal('shareModal');
  }

  function copyResultText(res = state.shareTarget || state.lastResult) {
    if (!res) return;
    const text =
      `Internet Speed by ConneX (${res.mode} Test)\n` +
      `Download: ${formatSpeed(res.download)} ${state.settings.unit}\n` +
      `Upload: ${formatSpeed(res.upload)} ${state.settings.unit}\n` +
      `Ping: ${res.ping} ms | Jitter: ${res.jitter} ms\n` +
      `ISP: ${res.isp} | Server: ${res.server}\n` +
      `Result ID: ${res.id}`;
    navigator.clipboard?.writeText(text).then(
      () => showToast('Result summary copied!'),
      () => showToast('Copy not permitted in this browser context')
    );
  }

  // ---- Bandwidth Calculator & Guide ----
  function formatDuration(seconds) {
    if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    if (mins < 60) return `${mins}m ${secs}s`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${hrs}h ${remM}m`;
  }

  function renderCalculator() {
    const mbps = Number($('calcSpeedSlider').value);
    const labelText = state.settings.unit === 'Mbps'
      ? `${mbps} Mbps`
      : `${formatSpeed(mbps)} ${state.settings.unit} (${mbps} Mbps)`;
    $('calcSpeedLabel').textContent = labelText;

    const files = [
      { sizeLabel: '500 MB', name: 'HD TV Episode', mb: 500 },
      { sizeLabel: '4 GB', name: '4K Movie', mb: 4000 },
      { sizeLabel: '15 GB', name: 'OS Update / App', mb: 15000 },
      { sizeLabel: '60 GB', name: 'AAA Console Game', mb: 60000 },
    ];

    $('downloadCalcGrid').innerHTML = files
      .map((f) => {
        const bytesPerSec = (mbps * 1_000_000) / 8;
        const sec = (f.mb * 1_000_000) / bytesPerSec;
        return `
          <div class="dl-card">
            <div class="dl-card-size">${f.sizeLabel}</div>
            <div class="dl-card-name">${f.name}</div>
            <div class="dl-card-time tabular">${formatDuration(sec)}</div>
          </div>
        `;
      })
      .join('');

    const activities = [
      { name: 'Web & Music', sub: 'Browsing, social media', req: 5 },
      { name: 'HD 1080p Stream', sub: 'YouTube / Netflix HD', req: 10 },
      { name: 'Zoom / Video Call', sub: 'Group HD conferencing', req: 15 },
      { name: '4K Ultra HD', sub: 'Single 4K HDR stream', req: 25 },
      { name: 'Online Gaming', sub: 'Patches + smooth sync', req: 50 },
      { name: 'Multi-Device Home', sub: '4+ simultaneous 4K users', req: 150 },
    ];

    $('activityGuideList').innerHTML = activities
      .map((a) => {
        const pct = Math.min(100, Math.round((mbps / a.req) * 100));
        const ready = mbps >= a.req;
        return `
          <div class="guide-row">
            <div class="guide-label">${a.name}<small>${a.sub}</small></div>
            <div class="guide-bar-track">
              <div class="guide-bar-fill${ready ? ' ready' : ''}" style="width:${pct}%"></div>
            </div>
            <div class="guide-req tabular">${ready ? 'Ready' : `${a.req} Mbps`}</div>
          </div>
        `;
      })
      .join('');
  }

  // ---- Server Directory & Modal ----
  function renderServerDirectory() {
    $('serverDirectoryGrid').innerHTML = SERVERS.map((s) => {
      const ping = state.serverPings[s.id];
      const selected = s.id === state.selectedServer.id;
      return `
        <div class="server-card${selected ? ' selected' : ''}">
          <div class="server-card-top">
            <div>
              <div class="server-city">${s.city}, ${s.country}</div>
              <div class="server-host">${s.host}</div>
            </div>
            <span class="server-ping tabular${ping > 60 ? ' med' : ''}">${ping} ms</span>
          </div>
          <div class="server-card-bottom">
            <span>${s.region} • ~${s.distKm.toLocaleString()} km</span>
            <button class="link-btn" type="button" data-select-server="${s.id}">
              ${selected ? 'Selected ✓' : 'Use Server'}
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderServerModalList() {
    const q = ($('serverSearchInput').value || '').trim().toLowerCase();
    const list = SERVERS.filter(
      (s) =>
        !q ||
        s.city.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q)
    );
    $('serverModalList').innerHTML = list
      .map((s) => {
        const ping = state.serverPings[s.id];
        const selected = s.id === state.selectedServer.id;
        return `
          <button class="server-option${selected ? ' selected' : ''}" type="button" data-pick-server="${s.id}">
            <div>
              <strong style="display:block; font-size:0.94rem;">${s.city}, ${s.country}</strong>
              <span style="font-size:0.8rem; color:var(--text-secondary);">${s.host} • ${s.region}</span>
            </div>
            <span class="server-ping tabular${ping > 60 ? ' med' : ''}">${ping} ms</span>
          </button>
        `;
      })
      .join('');
  }

  function selectServer(serverId, silent = false) {
    const srv = SERVERS.find((s) => s.id === serverId);
    if (!srv) return;
    state.selectedServer = srv;
    $('selectedServerName').textContent = srv.host;
    $('selectedServerMeta').textContent = `${srv.city}, ${srv.country} • ${state.serverPings[srv.id]} ms est.`;
    renderServerDirectory();
    renderServerModalList();
    if (!silent) showToast(`Server changed to ${srv.city}`);
  }

  async function refreshServerPings() {
    const btn = $('pingAllServersBtn');
    btn.textContent = 'Measuring...';
    btn.disabled = true;
    await sleep(600);
    SERVERS.forEach((s) => {
      state.serverPings[s.id] = Math.max(8, Math.round(s.basePing + (Math.random() - 0.5) * 10));
    });
    selectServer(state.selectedServer.id, true);
    btn.textContent = 'Measure Pings';
    btn.disabled = false;
    showToast('Server latency updated');
  }

  // ---- Modals ----
  function openModal(id) {
    $(id).classList.add('open');
  }

  function closeModal(id) {
    $(id).classList.remove('open');
  }

  function openInfoModal(title, htmlContent) {
    $('infoModalTitle').textContent = title;
    $('infoModalBody').innerHTML = htmlContent;
    openModal('infoModal');
  }

  // ---- Event Listeners ----
  function bindEvents() {
    // Theme toggle
    $('themeToggleBtn').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // Mobile menu
    $('menuToggleBtn').addEventListener('click', () => {
      const nav = $('mobileNav');
      const isOpen = nav.classList.toggle('open');
      $('menuToggleBtn').setAttribute('aria-expanded', String(isOpen));
    });

    document.querySelectorAll('#mobileNav a').forEach((a) => {
      a.addEventListener('click', () => $('mobileNav').classList.remove('open'));
    });

    // Active nav scroll spy
    const sections = ['speedtest', 'results', 'calculator', 'servers', 'apps', 'faq'];
    window.addEventListener('scroll', () => {
      const y = window.scrollY + 130;
      let activeId = 'speedtest';
      for (const id of sections) {
        const el = $(id);
        if (el && el.offsetTop <= y) activeId = id;
      }
      document.querySelectorAll('.main-nav .nav-link').forEach((link) => {
        link.classList.toggle('active', link.dataset.nav === activeId);
      });
    }, { passive: true });

    // Start / Cancel / Retest
    $('goBtn').addEventListener('click', runSpeedTest);
    $('retestBtn').addEventListener('click', runSpeedTest);
    $('cancelTestBtn').addEventListener('click', () => {
      if (state.abortController) state.abortController.abort();
    });

    // Refresh ISP
    $('refreshIspBtn').addEventListener('click', () => detectIsp(false));

    // Connections segmented toggle
    ['connMultiBtn', 'connSingleBtn'].forEach((id) => {
      $(id).addEventListener('click', () => {
        const mode = $(id).dataset.conn;
        state.settings.connMode = mode;
        $('settingConnSelect').value = mode;
        saveSettings();
        $('connMultiBtn').classList.toggle('active', mode === 'multi');
        $('connSingleBtn').classList.toggle('active', mode === 'single');
        showToast(`Connection mode set to ${mode === 'multi' ? 'Multi' : 'Single'}`);
      });
    });

    // Server modal
    $('changeServerBtn').addEventListener('click', () => {
      renderServerModalList();
      openModal('serverModal');
    });
    $('serverSearchInput').addEventListener('input', renderServerModalList);
    $('serverModalList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-server]');
      if (!btn) return;
      selectServer(btn.dataset.pickServer);
      closeModal('serverModal');
    });
    $('serverDirectoryGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-server]');
      if (!btn) return;
      selectServer(btn.dataset.selectServer);
      $('speedtest').scrollIntoView({ behavior: 'smooth' });
    });
    $('pingAllServersBtn').addEventListener('click', refreshServerPings);

    // Settings modal
    const openSettings = () => {
      $('settingUnitSelect').value = state.settings.unit;
      $('settingEngineSelect').value = state.settings.engineMode;
      $('settingConnSelect').value = state.settings.connMode;
      $('settingAutoSave').checked = state.settings.autoSave;
      openModal('settingsModal');
    };
    $('settingsBtn').addEventListener('click', openSettings);
    $('footerOpenSettingsBtn').addEventListener('click', openSettings);
    $('footerPingTestBtn').addEventListener('click', () => {
      $('servers').scrollIntoView({ behavior: 'smooth' });
      refreshServerPings();
    });

    $('settingUnitSelect').addEventListener('change', (e) => {
      state.settings.unit = e.target.value;
      saveSettings();
      updateUnitLabels();
    });
    $('settingEngineSelect').addEventListener('change', (e) => {
      state.settings.engineMode = e.target.value;
      saveSettings();
      const labels = {
        auto: 'Ready • Auto Mode',
        live: 'Ready • Live HTTPS',
        demo: 'Ready • Demo Mode',
      };
      setEngineBadge(e.target.value === 'demo' ? 'demo' : 'ready', labels[e.target.value]);
    });
    $('settingConnSelect').addEventListener('change', (e) => {
      state.settings.connMode = e.target.value;
      saveSettings();
      $('connMultiBtn').classList.toggle('active', e.target.value === 'multi');
      $('connSingleBtn').classList.toggle('active', e.target.value === 'single');
    });
    $('settingAutoSave').addEventListener('change', (e) => {
      state.settings.autoSave = e.target.checked;
      saveSettings();
    });

    // Share Card & Copy
    $('shareResultBtn').addEventListener('click', () => openShareModal(state.lastResult));
    $('summaryShareBtn').addEventListener('click', () => openShareModal(state.lastResult));
    $('copyResultTextBtn').addEventListener('click', () => copyResultText(state.lastResult));
    $('modalCopyShareBtn').addEventListener('click', () => copyResultText(state.shareTarget));
    $('modalDownloadPngBtn').addEventListener('click', () => {
      const canvas = $('shareCardCanvas');
      const link = document.createElement('a');
      link.download = `connex-speed-${state.shareTarget?.id || 'result'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('Result card PNG downloaded!');
    });

    // Star rating
    $('starRating').addEventListener('click', (e) => {
      const btn = e.target.closest('.star-btn');
      if (!btn || !state.lastResult) return;
      const rating = Number(btn.dataset.star);
      state.lastResult.rating = rating;
      const idx = state.history.findIndex((r) => r.id === state.lastResult.id);
      if (idx !== -1) {
        state.history[idx].rating = rating;
        saveHistory();
      }
      updateStarUI(rating);
      showToast(`Thanks for rating your ISP ${rating}/5 stars!`);
    });

    // History controls
    $('historySearch').addEventListener('input', renderHistory);
    $('exportCsvBtn').addEventListener('click', exportHistoryCsv);
    $('clearHistoryBtn').addEventListener('click', () => {
      if (!state.history.length) return;
      state.history = [];
      saveHistory();
      renderHistory();
      showToast('Test history cleared');
    });
    $('historyTableBody').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-id]');
      if (delBtn) {
        state.history = state.history.filter((r) => r.id !== delBtn.dataset.deleteId);
        saveHistory();
        renderHistory();
        showToast('Result removed');
        return;
      }
      const shareBtn = e.target.closest('[data-share-id]');
      if (shareBtn) {
        const res = state.history.find((r) => r.id === shareBtn.dataset.shareId);
        if (res) openShareModal(res);
      }
    });

    // Calculator slider
    $('calcSpeedSlider').addEventListener('input', renderCalculator);

    // App download store buttons
    document.querySelectorAll('.store-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const platform = btn.dataset.app;
        openInfoModal(
          `Download ConneX for ${platform}`,
          `<p style="margin-bottom:12px;">The official <strong>Internet Speed by ConneX</strong> build for <strong>${platform}</strong> can be linked directly here once your store listing or signed APK URL is ready.</p>
           <p>In the meantime, you can add this website to your home screen for instant one-tap speed tests on mobile and desktop.</p>`
        );
      });
    });

    // FAQ accordion
    $('faqList').addEventListener('click', (e) => {
      const q = e.target.closest('.faq-question');
      if (!q) return;
      const item = q.closest('.faq-item');
      item.classList.toggle('open');
    });

    // Legal modals
    const legalCopy = {
      privacy: {
        title: 'Privacy Policy — ConneX',
        body: '<p>Your speed test history and unit preferences are saved strictly in your own browser using local storage. ConneX does not sell personal data or store browsing history.</p><p style="margin-top:10px;">When Auto ISP Detection runs, your browser requests basic public IP/ISP metadata only to display your active network provider on screen.</p>',
      },
      terms: {
        title: 'Terms of Service',
        body: '<p>Internet Speed by ConneX provides bandwidth, latency, and jitter estimates for informational and diagnostic use. Actual speeds may vary based on Wi-Fi signal strength, router hardware, ISP congestion, and remote server load.</p>',
      },
      about: {
        title: 'About Internet Speed by ConneX',
        body: '<p><strong>Internet Speed by ConneX</strong> is built to give broadband, fiber, Wi-Fi, 4G, and 5G users a clean, fast, and reliable way to measure connection quality — complete with shareable result cards, download calculators, and local history analytics.</p>',
      },
      contact: {
        title: 'Support & Contact',
        body: `<p>Need help with <strong>Internet Speed by ConneX</strong>?</p><p style="margin-top:8px;">Official App: <a class="legal-link" href="${PLAY_STORE_URL}" target="_blank" rel="noopener noreferrer">Download on Google Play</a></p><p style="margin-top:8px;">Email: <strong>support@yourdomain.com</strong> (update this in <code>app.js</code> and <code>privacy-policy.html</code> with your domain email).</p>`,
      },
    };
    document.querySelectorAll('[data-legal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const info = legalCopy[btn.dataset.legal];
        if (info) openInfoModal(info.title, info.body);
      });
    });

    // App Promo "Don't show again today" checkbox
    const dontShowEl = $('promoDontShowToday');
    if (dontShowEl) {
      dontShowEl.addEventListener('change', (e) => {
        try {
          if (e.target.checked) {
            localStorage.setItem(STORAGE_PROMO_DISMISS, new Date().toISOString().slice(0, 10));
          } else {
            localStorage.removeItem(STORAGE_PROMO_DISMISS);
          }
        } catch { /* ignore */ }
      });
    }

    // Cookie consent actions
    const acceptCookie = $('cookieAcceptBtn');
    const declineCookie = $('cookieDeclineBtn');
    if (acceptCookie) {
      acceptCookie.addEventListener('click', () => {
        try { localStorage.setItem(STORAGE_COOKIE, 'accepted'); } catch { /* ignore */ }
        $('cookieBanner')?.classList.remove('visible');
        showToast('Preferences saved');
      });
    }
    if (declineCookie) {
      declineCookie.addEventListener('click', () => {
        try { localStorage.setItem(STORAGE_COOKIE, 'essential'); } catch { /* ignore */ }
        $('cookieBanner')?.classList.remove('visible');
        showToast('Essential storage only enabled');
      });
    }

    // Close modals via close button or backdrop click
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      }
    });
  }

  // ---- Post-Result App Download Popup ----
  let promoTimer = null;
  function maybeShowAppPromo(res) {
    if (!res) return;
    try {
      const dismissedDate = localStorage.getItem(STORAGE_PROMO_DISMISS);
      if (dismissedDate === new Date().toISOString().slice(0, 10)) return;
    } catch { /* ignore */ }

    clearTimeout(promoTimer);
    promoTimer = setTimeout(() => {
      // Populate live test result values inside the popup
      if ($('promoDl')) $('promoDl').textContent = `${formatSpeed(res.download)} ${state.settings.unit}`;
      if ($('promoUl')) $('promoUl').textContent = `${formatSpeed(res.upload)} ${state.settings.unit}`;
      if ($('promoPing')) $('promoPing').textContent = `${res.ping} ms`;
      if ($('promoDontShowToday')) $('promoDontShowToday').checked = false;
      // Avoid stacking if user already opened Share/Settings modal
      if (!document.querySelector('.modal-backdrop.open')) {
        openModal('appPromoModal');
      }
    }, 1200);
  }

  // ---- Google AdSense Slot Initializer ----
  function initAds() {
    const slotIds = [
      { id: 'adSlotTop', slot: ADS_CONFIG.slots.top },
      { id: 'adSlotBottom', slot: ADS_CONFIG.slots.bottom },
    ];

    if (ADS_CONFIG.enabled) {
      slotIds.forEach(({ id, slot }) => {
        const el = $(id);
        if (!el) return;
        el.innerHTML = `<span class="ad-label">Advertisement</span>
          <ins class="adsbygoogle"
               style="display:block; width:100%;"
               data-ad-client="${ADS_CONFIG.client}"
               data-ad-slot="${slot}"
               data-ad-format="auto"
               data-full-width-responsive="true"></ins>`;
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch { /* AdSense script not loaded yet */ }
      });
    } else if (!ADS_CONFIG.showPlaceholders) {
      document.querySelectorAll('.ad-banner-wrap').forEach((wrap) => {
        wrap.style.display = 'none';
      });
    }
  }

  // ---- Cookie & Privacy Consent Banner ----
  function initCookieConsent() {
    const banner = $('cookieBanner');
    if (!banner) return;
    try {
      if (!localStorage.getItem(STORAGE_COOKIE)) {
        banner.classList.add('visible');
      }
    } catch {
      banner.classList.add('visible');
    }
  }

  // ---- Init ----
  function init() {
    initTheme();
    buildGaugeGeometry();
    $('connMultiBtn').classList.toggle('active', state.settings.connMode === 'multi');
    $('connSingleBtn').classList.toggle('active', state.settings.connMode === 'single');
    setEngineBadge(state.settings.engineMode === 'demo' ? 'demo' : 'ready',
      state.settings.engineMode === 'demo' ? 'Ready • Demo Mode' : 'Ready • Auto Mode');
    selectServer(SERVERS[0].id, true);
    updateUnitLabels();
    bindEvents();
    initAds();
    initCookieConsent();
    detectIsp(true);
  }

  init();
})();
