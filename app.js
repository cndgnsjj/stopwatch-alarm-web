import {
  padZero,
  formatStopwatch,
  computeLapStats,
  computeNextAlarmTimestamp,
  formatCountdown,
  formatRepeatDays,
} from './time-utils.js';

const STORAGE_ALARMS_KEY = 'chronodesk.alarms.v1';
const STORAGE_THEME_KEY = 'chronodesk.theme.v1';
const DIAL_CIRCUMFERENCE = 2 * Math.PI * 108;

// ---------------------------------------------------------------------------
// Web Audio Synthesizer (zero external asset dependencies)
// ---------------------------------------------------------------------------
class AlarmSoundEngine {
  constructor() {
    this.ctx = null;
    this.loopTimer = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playToneOnce(tone = 'chime') {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (tone === 'digital') {
      [0, 0.14, 0.28].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1046.5, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.11);
      });
      return;
    }

    if (tone === 'bell') {
      [523.25, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.22;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.7);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.72);
      });
      return;
    }

    // Default: Classic Chime (C5 - E5 - G5 arpeggio)
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.14;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  startLoop(tone = 'chime') {
    this.stopLoop();
    this.playToneOnce(tone);
    this.loopTimer = window.setInterval(() => {
      this.playToneOnce(tone);
    }, 1500);
  }

  stopLoop() {
    if (this.loopTimer !== null) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }
}

const soundEngine = new AlarmSoundEngine();

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const els = {
  liveClockTime: document.getElementById('live-clock-time'),
  liveClockDate: document.getElementById('live-clock-date'),
  themeToggle: document.getElementById('btn-theme-toggle'),
  themeToggleLabel: document.getElementById('theme-toggle-label'),

  tabStopwatch: document.getElementById('tab-stopwatch'),
  tabAlarm: document.getElementById('tab-alarm'),
  panelStopwatch: document.getElementById('panel-stopwatch'),
  panelAlarm: document.getElementById('panel-alarm'),
  activeAlarmBadge: document.getElementById('active-alarm-badge'),

  dialProgress: document.getElementById('dial-progress'),
  stopwatchStatus: document.getElementById('stopwatch-status'),
  stopwatchDisplay: document.getElementById('stopwatch-display'),
  currentLapDisplay: document.getElementById('current-lap-display'),
  btnStartPause: document.getElementById('btn-start-pause'),
  btnLap: document.getElementById('btn-lap'),
  btnReset: document.getElementById('btn-reset'),
  btnCopyLaps: document.getElementById('btn-copy-laps'),
  lapStats: document.getElementById('lap-stats'),
  statLapCount: document.getElementById('stat-lap-count'),
  statLapAvg: document.getElementById('stat-lap-avg'),
  statLapBest: document.getElementById('stat-lap-best'),
  lapEmpty: document.getElementById('lap-empty'),
  lapTableWrap: document.getElementById('lap-table-wrap'),
  lapListBody: document.getElementById('lap-list-body'),

  alarmForm: document.getElementById('alarm-form'),
  alarmTimeInput: document.getElementById('alarm-time-input'),
  alarmToneSelect: document.getElementById('alarm-tone-select'),
  alarmLabelInput: document.getElementById('alarm-label-input'),
  alarmDaysPicker: document.getElementById('alarm-days-picker'),
  btnQuick10s: document.getElementById('btn-quick-10s'),
  btnQuick30s: document.getElementById('btn-quick-30s'),
  btnPreviewSound: document.getElementById('btn-preview-sound'),
  alarmTotalLabel: document.getElementById('alarm-total-label'),
  alarmEmpty: document.getElementById('alarm-empty'),
  alarmList: document.getElementById('alarm-list'),

  alarmOverlay: document.getElementById('alarm-overlay'),
  ringTime: document.getElementById('ring-time'),
  ringLabel: document.getElementById('ring-label'),
  btnSnooze: document.getElementById('btn-snooze'),
  btnDismiss: document.getElementById('btn-dismiss'),

  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove('is-visible');
  }, 2400);
}

// ---------------------------------------------------------------------------
// Theme & Tab Navigation
// ---------------------------------------------------------------------------
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  els.themeToggleLabel.textContent = theme === 'dark' ? '라이트' : '다크';
  try {
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

const savedTheme = (() => {
  try {
    return localStorage.getItem(STORAGE_THEME_KEY);
  } catch {
    return null;
  }
})();
applyTheme(savedTheme === 'dark' ? 'dark' : 'light');

els.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

function switchTab(target) {
  const isStopwatch = target === 'stopwatch';
  els.tabStopwatch.setAttribute('aria-selected', String(isStopwatch));
  els.tabAlarm.setAttribute('aria-selected', String(!isStopwatch));
  els.panelStopwatch.classList.toggle('is-active', isStopwatch);
  els.panelAlarm.classList.toggle('is-active', !isStopwatch);
}

els.tabStopwatch.addEventListener('click', () => switchTab('stopwatch'));
els.tabAlarm.addEventListener('click', () => switchTab('alarm'));

// ---------------------------------------------------------------------------
// Stopwatch State & Rendering
// ---------------------------------------------------------------------------
const sw = {
  running: false,
  accumulatedMs: 0,
  startedAt: 0,
  lastLapTotalMs: 0,
  laps: [],
  rafId: null,
};

function getElapsedMs() {
  if (!sw.running) return sw.accumulatedMs;
  return sw.accumulatedMs + (performance.now() - sw.startedAt);
}

function renderStopwatchDigits() {
  const totalMs = getElapsedMs();
  const formatted = formatStopwatch(totalMs);
  const mainPart =
    Number(formatted.hours) > 0
      ? `${formatted.hours}:${formatted.minutes}:${formatted.seconds}`
      : `${formatted.minutes}:${formatted.seconds}`;

  els.stopwatchDisplay.innerHTML = `${mainPart}<span class="stopwatch-cs">.${formatted.centiseconds}</span>`;

  const currentLapMs = Math.max(0, totalMs - sw.lastLapTotalMs);
  const lapFormatted = formatStopwatch(currentLapMs);
  els.currentLapDisplay.textContent = `랩 ${sw.laps.length + 1} · ${lapFormatted.formatted}`;

  const offset = DIAL_CIRCUMFERENCE * (1 - formatted.secondProgress);
  els.dialProgress.setAttribute('stroke-dashoffset', offset.toFixed(2));
}

function tickStopwatch() {
  renderStopwatchDigits();
  if (sw.running) {
    sw.rafId = requestAnimationFrame(tickStopwatch);
  }
}

function syncStopwatchButtons() {
  els.btnStartPause.textContent = sw.running ? '일시정지' : sw.accumulatedMs > 0 ? '재개' : '시작';
  els.stopwatchStatus.textContent = sw.running ? '측정 중' : sw.accumulatedMs > 0 ? '일시정지' : '대기 중';
  els.stopwatchStatus.classList.toggle('is-running', sw.running);
  els.btnLap.disabled = !sw.running;
  els.btnReset.disabled = sw.running || sw.accumulatedMs === 0;
  els.btnCopyLaps.disabled = sw.laps.length === 0;
}

function toggleStopwatch() {
  if (sw.running) {
    sw.accumulatedMs = getElapsedMs();
    sw.running = false;
    if (sw.rafId !== null) {
      cancelAnimationFrame(sw.rafId);
      sw.rafId = null;
    }
    renderStopwatchDigits();
  } else {
    sw.startedAt = performance.now();
    sw.running = true;
    sw.rafId = requestAnimationFrame(tickStopwatch);
  }
  syncStopwatchButtons();
}

function recordLap() {
  if (!sw.running) return;
  const totalMs = getElapsedMs();
  const splitMs = Math.max(0, totalMs - sw.lastLapTotalMs);
  sw.lastLapTotalMs = totalMs;
  sw.laps.unshift({
    id: sw.laps.length + 1,
    splitMs,
    totalMs,
  });
  renderLaps();
  syncStopwatchButtons();
}

function resetStopwatch() {
  if (sw.running) return;
  sw.accumulatedMs = 0;
  sw.lastLapTotalMs = 0;
  sw.laps = [];
  renderStopwatchDigits();
  renderLaps();
  syncStopwatchButtons();
}

function renderLaps() {
  const stats = computeLapStats(sw.laps);
  const hasLaps = stats.count > 0;
  els.lapEmpty.hidden = hasLaps;
  els.lapTableWrap.hidden = !hasLaps;
  els.lapStats.hidden = !hasLaps;

  if (!hasLaps) {
    els.lapListBody.innerHTML = '';
    return;
  }

  els.statLapCount.textContent = `${stats.count}회`;
  els.statLapAvg.textContent = formatStopwatch(stats.averageMs).formatted;
  els.statLapBest.textContent = formatStopwatch(stats.fastestMs).formatted;

  els.lapListBody.innerHTML = sw.laps
    .map((lap) => {
      let badge = '';
      if (lap.id === stats.fastestId) {
        badge = '<span class="lap-tag lap-tag-fastest">최고</span>';
      } else if (lap.id === stats.slowestId) {
        badge = '<span class="lap-tag lap-tag-slowest">최저</span>';
      }
      return `
        <tr>
          <td>랩 ${lap.id}${badge}</td>
          <td>${formatStopwatch(lap.splitMs).formatted}</td>
          <td>${formatStopwatch(lap.totalMs).formatted}</td>
        </tr>
      `;
    })
    .join('');
}

els.btnStartPause.addEventListener('click', toggleStopwatch);
els.btnLap.addEventListener('click', recordLap);
els.btnReset.addEventListener('click', resetStopwatch);

els.btnCopyLaps.addEventListener('click', async () => {
  if (sw.laps.length === 0) return;
  const rows = [
    'Lap,Split,Total',
    ...[...sw.laps]
      .reverse()
      .map((l) => `${l.id},${formatStopwatch(l.splitMs).formatted},${formatStopwatch(l.totalMs).formatted}`),
  ];
  try {
    await navigator.clipboard.writeText(rows.join('\n'));
    showToast('랩 타임 CSV가 클립보드에 복사되었습니다.');
  } catch {
    showToast('클립보드 복사를 지원하지 않는 환경입니다.');
  }
});

// Keyboard shortcuts when stopwatch tab is active and user isn't typing in an input
window.addEventListener('keydown', (event) => {
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (!els.panelStopwatch.classList.contains('is-active')) return;
  if (els.alarmOverlay.classList.contains('is-open')) return;

  if (event.code === 'Space') {
    event.preventDefault();
    toggleStopwatch();
  } else if (event.key.toLowerCase() === 'l' && sw.running) {
    event.preventDefault();
    recordLap();
  } else if (event.key.toLowerCase() === 'r' && !sw.running && sw.accumulatedMs > 0) {
    event.preventDefault();
    resetStopwatch();
  }
});

// ---------------------------------------------------------------------------
// Alarm Manager State & Persistence
// ---------------------------------------------------------------------------
const TONE_LABELS = {
  chime: '클래식 차임',
  digital: '디지털 비프',
  bell: '부드러운 벨',
};

let alarms = loadAlarms();
let activeRingingAlarm = null;

function loadAlarms() {
  try {
    const raw = localStorage.getItem(STORAGE_ALARMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveAlarms() {
  try {
    localStorage.setItem(STORAGE_ALARMS_KEY, JSON.stringify(alarms));
  } catch {
    // ignore storage errors
  }
}

function setDefaultAlarmInput() {
  const next = new Date(Date.now() + 5 * 60 * 1000);
  els.alarmTimeInput.value = `${padZero(next.getHours())}:${padZero(next.getMinutes())}`;
}

function getSelectedDays() {
  return Array.from(els.alarmDaysPicker.querySelectorAll('.day-chip[aria-pressed="true"]')).map((btn) =>
    Number(btn.dataset.day)
  );
}

function resetSelectedDays() {
  els.alarmDaysPicker.querySelectorAll('.day-chip').forEach((btn) => {
    btn.setAttribute('aria-pressed', 'false');
  });
}

els.alarmDaysPicker.addEventListener('click', (event) => {
  const btn = event.target.closest('.day-chip');
  if (!btn) return;
  const pressed = btn.getAttribute('aria-pressed') === 'true';
  btn.setAttribute('aria-pressed', String(!pressed));
});

function addAlarm({ hour, minute, second = 0, label, tone, days = [], targetTimestamp = null }) {
  const now = new Date();
  const baseAlarm = {
    id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    hour,
    minute,
    second,
    label: label.trim() || '알람',
    tone: TONE_LABELS[tone] ? tone : 'chime',
    days,
    enabled: true,
    targetTimestamp,
    nextTriggerAt: 0,
  };
  baseAlarm.nextTriggerAt = computeNextAlarmTimestamp(baseAlarm, now);
  alarms.push(baseAlarm);
  alarms.sort((a, b) => a.nextTriggerAt - b.nextTriggerAt);
  saveAlarms();
  renderAlarms();
  return baseAlarm;
}

els.alarmForm.addEventListener('submit', (event) => {
  event.preventDefault();
  soundEngine.ensureContext();

  const timeVal = els.alarmTimeInput.value;
  if (!timeVal || !timeVal.includes(':')) return;
  const [hh, mm] = timeVal.split(':').map(Number);

  const created = addAlarm({
    hour: hh,
    minute: mm,
    label: els.alarmLabelInput.value,
    tone: els.alarmToneSelect.value,
    days: getSelectedDays(),
  });

  els.alarmLabelInput.value = '';
  resetSelectedDays();
  showToast(`${padZero(created.hour)}:${padZero(created.minute)} 알람이 추가되었습니다.`);
});

function addQuickTestAlarm(delaySeconds) {
  soundEngine.ensureContext();
  const target = new Date(Date.now() + delaySeconds * 1000);
  addAlarm({
    hour: target.getHours(),
    minute: target.getMinutes(),
    second: target.getSeconds(),
    label: `${delaySeconds}초 테스트 알람`,
    tone: els.alarmToneSelect.value,
    days: [],
    targetTimestamp: target.getTime(),
  });
  showToast(`${delaySeconds}초 뒤에 테스트 알람이 울립니다.`);
}

els.btnQuick10s.addEventListener('click', () => addQuickTestAlarm(10));
els.btnQuick30s.addEventListener('click', () => addQuickTestAlarm(30));
els.btnPreviewSound.addEventListener('click', () => {
  soundEngine.playToneOnce(els.alarmToneSelect.value);
  showToast(`${TONE_LABELS[els.alarmToneSelect.value]} 미리듣기 재생`);
});

function toggleAlarmEnabled(id, enabled) {
  const alarm = alarms.find((a) => a.id === id);
  if (!alarm) return;
  alarm.enabled = enabled;
  if (enabled) {
    // Recalculate next occurrence from now
    alarm.targetTimestamp = null;
    alarm.nextTriggerAt = computeNextAlarmTimestamp(alarm, new Date());
  }
  saveAlarms();
  renderAlarms();
}

function deleteAlarm(id) {
  alarms = alarms.filter((a) => a.id !== id);
  saveAlarms();
  renderAlarms();
  showToast('알람이 삭제되었습니다.');
}

function renderAlarms() {
  const nowMs = Date.now();
  const enabledCount = alarms.filter((a) => a.enabled).length;
  els.activeAlarmBadge.textContent = String(enabledCount);
  els.alarmTotalLabel.textContent = `${alarms.length}개 등록됨 · ${enabledCount}개 활성`;
  els.alarmEmpty.hidden = alarms.length > 0;

  if (alarms.length === 0) {
    els.alarmList.innerHTML = '';
    return;
  }

  els.alarmList.innerHTML = alarms
    .map((alarm) => {
      const timeStr =
        alarm.targetTimestamp != null
          ? `${padZero(alarm.hour)}:${padZero(alarm.minute)}:${padZero(alarm.second || 0)}`
          : `${padZero(alarm.hour)}:${padZero(alarm.minute)}`;

      const countdown = alarm.enabled
        ? `<span class="alarm-countdown">${formatCountdown(alarm.nextTriggerAt - nowMs)}</span>`
        : '<span class="alarm-meta">꺼짐</span>';

      return `
        <li class="alarm-item ${alarm.enabled ? '' : 'is-disabled'}" data-alarm-id="${alarm.id}">
          <div class="alarm-info">
            <div class="alarm-time-row">
              <span class="alarm-time">${timeStr}</span>
              ${countdown}
            </div>
            <div class="alarm-meta">
              <span>${escapeHtml(alarm.label)}</span>
              <span>·</span>
              <span>${formatRepeatDays(alarm.days)}</span>
              <span>·</span>
              <span>${TONE_LABELS[alarm.tone] || '클래식 차임'}</span>
            </div>
          </div>
          <div class="alarm-controls">
            <label class="switch" aria-label="${escapeHtml(alarm.label)} 알람 활성화 전환">
              <input type="checkbox" data-action="toggle" ${alarm.enabled ? 'checked' : ''} />
              <span class="switch-slider"></span>
            </label>
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete">삭제</button>
          </div>
        </li>
      `;
    })
    .join('');
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

els.alarmList.addEventListener('change', (event) => {
  const checkbox = event.target.closest('input[data-action="toggle"]');
  if (!checkbox) return;
  const item = checkbox.closest('.alarm-item');
  if (!item) return;
  soundEngine.ensureContext();
  toggleAlarmEnabled(item.dataset.alarmId, checkbox.checked);
});

els.alarmList.addEventListener('click', (event) => {
  const deleteBtn = event.target.closest('button[data-action="delete"]');
  if (!deleteBtn) return;
  const item = deleteBtn.closest('.alarm-item');
  if (!item) return;
  deleteAlarm(item.dataset.alarmId);
});

// ---------------------------------------------------------------------------
// Ringing Modal & Live Clock Loop
// ---------------------------------------------------------------------------
function triggerAlarm(alarm) {
  activeRingingAlarm = alarm;
  const timeStr =
    alarm.targetTimestamp != null
      ? `${padZero(alarm.hour)}:${padZero(alarm.minute)}:${padZero(alarm.second || 0)}`
      : `${padZero(alarm.hour)}:${padZero(alarm.minute)}`;

  els.ringTime.textContent = timeStr;
  els.ringLabel.textContent = alarm.label || '알람';
  els.alarmOverlay.classList.add('is-open');
  soundEngine.startLoop(alarm.tone);

  // Schedule next occurrence or disable one-shot alarm
  if (Array.isArray(alarm.days) && alarm.days.length > 0) {
    alarm.targetTimestamp = null;
    alarm.nextTriggerAt = computeNextAlarmTimestamp(alarm, new Date(Date.now() + 1500));
  } else {
    alarm.enabled = false;
  }
  saveAlarms();
  renderAlarms();
}

function stopRinging() {
  soundEngine.stopLoop();
  els.alarmOverlay.classList.remove('is-open');
  activeRingingAlarm = null;
}

els.btnDismiss.addEventListener('click', () => {
  stopRinging();
  showToast('알람을 껐습니다.');
});

els.btnSnooze.addEventListener('click', () => {
  const tone = activeRingingAlarm?.tone || 'chime';
  const baseLabel = activeRingingAlarm?.label || '알람';
  stopRinging();
  const target = new Date(Date.now() + 5 * 60 * 1000);
  addAlarm({
    hour: target.getHours(),
    minute: target.getMinutes(),
    second: target.getSeconds(),
    label: `${baseLabel} (스누즈)`,
    tone,
    days: [],
    targetTimestamp: target.getTime(),
  });
  showToast('5분 뒤 다시 울리도록 스누즈 설정되었습니다.');
});

function updateClockAndCheckAlarms() {
  const now = new Date();
  els.liveClockTime.textContent = `${padZero(now.getHours())}:${padZero(now.getMinutes())}:${padZero(now.getSeconds())}`;
  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
  els.liveClockDate.textContent = `${now.getFullYear()}.${padZero(now.getMonth() + 1)}.${padZero(now.getDate())} (${weekdays[now.getDay()]})`;

  const nowMs = now.getTime();
  for (const alarm of alarms) {
    if (alarm.enabled && nowMs >= alarm.nextTriggerAt) {
      triggerAlarm(alarm);
      break;
    }
  }

  // Refresh countdown labels every second when alarms exist
  if (alarms.length > 0 && els.panelAlarm.classList.contains('is-active')) {
    renderAlarms();
  }
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
setDefaultAlarmInput();
renderStopwatchDigits();
syncStopwatchButtons();
renderAlarms();
updateClockAndCheckAlarms();
window.setInterval(updateClockAndCheckAlarms, 1000);
