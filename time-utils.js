/**
 * Pure time calculation and formatting utilities for ChronoDesk
 * (Stopwatch & Alarm web service).
 */

/**
 * Pad a non-negative integer with leading zeros.
 * @param {number} value
 * @param {number} [length=2]
 * @returns {string}
 */
export function padZero(value, length = 2) {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  return String(safe).padStart(length, '0');
}

/**
 * Format elapsed milliseconds for stopwatch display.
 * @param {number} elapsedMs
 * @returns {{ hours: string, minutes: string, seconds: string, centiseconds: string, formatted: string, secondProgress: number }}
 */
export function formatStopwatch(elapsedMs) {
  const clamped = Math.max(0, Math.floor(Number.isFinite(elapsedMs) ? elapsedMs : 0));
  const totalCentiseconds = Math.floor(clamped / 10);
  const centiseconds = totalCentiseconds % 100;
  const totalSeconds = Math.floor(totalCentiseconds / 100);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const hh = padZero(hours);
  const mm = padZero(minutes);
  const ss = padZero(seconds);
  const cs = padZero(centiseconds);

  const secondProgress = (clamped % 60000) / 60000;

  return {
    hours: hh,
    minutes: mm,
    seconds: ss,
    centiseconds: cs,
    formatted: hours > 0 ? `${hh}:${mm}:${ss}.${cs}` : `${mm}:${ss}.${cs}`,
    secondProgress,
  };
}

/**
 * Compute lap statistics (average, fastest, slowest lap ids).
 * @param {Array<{ id: number, splitMs: number, totalMs: number }>} laps
 * @returns {{ count: number, averageMs: number, fastestId: number | null, slowestId: number | null, fastestMs: number | null, slowestMs: number | null }}
 */
export function computeLapStats(laps) {
  if (!Array.isArray(laps) || laps.length === 0) {
    return {
      count: 0,
      averageMs: 0,
      fastestId: null,
      slowestId: null,
      fastestMs: null,
      slowestMs: null,
    };
  }

  let sum = 0;
  let fastest = laps[0];
  let slowest = laps[0];

  for (const lap of laps) {
    sum += lap.splitMs;
    if (lap.splitMs < fastest.splitMs) fastest = lap;
    if (lap.splitMs > slowest.splitMs) slowest = lap;
  }

  const showExtremes = laps.length >= 2 && fastest.splitMs !== slowest.splitMs;

  return {
    count: laps.length,
    averageMs: Math.round(sum / laps.length),
    fastestId: showExtremes ? fastest.id : null,
    slowestId: showExtremes ? slowest.id : null,
    fastestMs: fastest.splitMs,
    slowestMs: slowest.splitMs,
  };
}

/**
 * Compute the next trigger timestamp (in ms since epoch) for an alarm.
 * Supports either an explicit one-shot `targetTimestamp` (for quick-test alarms)
 * or a wall-clock `{ hour, minute, days }` schedule where `days` is an array of
 * weekday indices (0 = Sun ... 6 = Sat; empty array = one-shot next occurrence).
 *
 * @param {{ hour: number, minute: number, second?: number, days?: number[], targetTimestamp?: number | null }} alarm
 * @param {Date} [now=new Date()]
 * @returns {number}
 */
export function computeNextAlarmTimestamp(alarm, now = new Date()) {
  if (typeof alarm.targetTimestamp === 'number' && Number.isFinite(alarm.targetTimestamp)) {
    return alarm.targetTimestamp;
  }

  const hour = Number(alarm.hour) || 0;
  const minute = Number(alarm.minute) || 0;
  const second = Number(alarm.second) || 0;
  const days = Array.isArray(alarm.days) ? alarm.days : [];

  const candidate = new Date(now.getTime());
  candidate.setHours(hour, minute, second, 0);

  if (days.length === 0) {
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  const validDays = new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (validDays.size === 0) {
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.getTime();
  }

  for (let offset = 0; offset <= 7; offset += 1) {
    const testDate = new Date(now.getTime());
    testDate.setDate(testDate.getDate() + offset);
    testDate.setHours(hour, minute, second, 0);
    if (validDays.has(testDate.getDay()) && testDate.getTime() > now.getTime()) {
      return testDate.getTime();
    }
  }

  return candidate.getTime();
}

/**
 * Format remaining milliseconds until an alarm triggers into concise Korean text.
 * @param {number} remainingMs
 * @returns {string}
 */
export function formatCountdown(remainingMs) {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return '곧 울림';
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}초 후`;
  }

  const totalMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  if (days > 0) {
    return remHours > 0 ? `${days}일 ${remHours}시간 후` : `${days}일 후`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}시간 ${minutes}분 후` : `${hours}시간 후`;
  }
  return seconds > 0 && totalMinutes < 5 ? `${minutes}분 ${seconds}초 후` : `${minutes}분 후`;
}

/**
 * Format repeat day indices to Korean display string.
 * @param {number[]} days
 * @returns {string}
 */
export function formatRepeatDays(days) {
  if (!Array.isArray(days) || days.length === 0) return '한 번만';
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return '매일';
  if (sorted.length === 5 && sorted.every((d, i) => d === i + 1)) return '평일';
  if (sorted.length === 2 && sorted[0] === 0 && sorted[1] === 6) return '주말';
  const labels = ['일', '월', '화', '수', '목', '금', '토'];
  return sorted.map((d) => labels[d]).join('·');
}
