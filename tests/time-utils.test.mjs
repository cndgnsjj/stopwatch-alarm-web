import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStopwatch,
  computeLapStats,
  computeNextAlarmTimestamp,
  formatCountdown,
  formatRepeatDays,
} from '../time-utils.js';

test('formatStopwatch formats milliseconds accurately with centiseconds and hours', () => {
  assert.equal(formatStopwatch(0).formatted, '00:00.00');
  assert.equal(formatStopwatch(61230).formatted, '01:01.23');
  assert.equal(formatStopwatch(3661050).formatted, '01:01:01.05');
  assert.equal(formatStopwatch(-500).formatted, '00:00.00');
});

test('computeLapStats identifies fastest, slowest, and average laps', () => {
  const empty = computeLapStats([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.fastestId, null);

  const single = computeLapStats([{ id: 1, splitMs: 2500, totalMs: 2500 }]);
  assert.equal(single.count, 1);
  assert.equal(single.fastestId, null);
  assert.equal(single.averageMs, 2500);

  const multi = computeLapStats([
    { id: 3, splitMs: 3200, totalMs: 8000 },
    { id: 2, splitMs: 1800, totalMs: 4800 },
    { id: 1, splitMs: 3000, totalMs: 3000 },
  ]);
  assert.equal(multi.count, 3);
  assert.equal(multi.fastestId, 2);
  assert.equal(multi.slowestId, 3);
  assert.equal(multi.averageMs, 2667);
});

test('computeNextAlarmTimestamp schedules future same-day and next-day alarms', () => {
  const now = new Date(2026, 11, 11, 10, 30, 0, 0); // Friday Dec 11, 2026 10:30:00

  const laterToday = computeNextAlarmTimestamp({ hour: 11, minute: 0, days: [] }, now);
  assert.equal(new Date(laterToday).getDate(), 11);
  assert.equal(new Date(laterToday).getHours(), 11);

  const tomorrow = computeNextAlarmTimestamp({ hour: 9, minute: 15, days: [] }, now);
  assert.equal(new Date(tomorrow).getDate(), 12);
  assert.equal(new Date(tomorrow).getHours(), 9);
  assert.equal(new Date(tomorrow).getMinutes(), 15);
});

test('computeNextAlarmTimestamp respects weekday repeat schedule', () => {
  const friday = new Date(2026, 11, 11, 10, 30, 0, 0); // Day 5 = Friday
  const mondayOnly = computeNextAlarmTimestamp({ hour: 8, minute: 0, days: [1] }, friday);
  const target = new Date(mondayOnly);
  assert.equal(target.getDay(), 1);
  assert.equal(target.getDate(), 14);
});

test('formatCountdown and formatRepeatDays return readable Korean labels', () => {
  assert.equal(formatCountdown(9500), '10초 후');
  assert.equal(formatCountdown(90 * 1000), '1분 30초 후');
  assert.equal(formatCountdown(2 * 3600 * 1000 + 15 * 60 * 1000), '2시간 15분 후');

  assert.equal(formatRepeatDays([]), '한 번만');
  assert.equal(formatRepeatDays([0, 1, 2, 3, 4, 5, 6]), '매일');
  assert.equal(formatRepeatDays([1, 2, 3, 4, 5]), '평일');
  assert.equal(formatRepeatDays([0, 6]), '주말');
  assert.equal(formatRepeatDays([1, 3, 5]), '월·수·금');
});
