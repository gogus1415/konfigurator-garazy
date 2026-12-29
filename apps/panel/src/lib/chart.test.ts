import { describe, expect, it } from 'vitest';
import { bucketLabel, bucketName, countAxis } from './chart';

describe('countAxis', () => {
  it('uses whole numbers and always covers the maximum', () => {
    expect(countAxis(0).ticks).toEqual([0, 1, 2, 3, 4]);
    expect(countAxis(5)).toEqual({ top: 6, ticks: [0, 2, 4, 6] });
    // Not up to 20: the columns would fill less than half of the chart.
    expect(countAxis(9)).toEqual({ top: 10, ticks: [0, 5, 10] });
    for (let max = 0; max < 3000; max++) {
      const { top, ticks } = countAxis(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(top).toBeLessThanOrEqual(Math.max(5, max * 2));
      expect(ticks.every(Number.isInteger)).toBe(true);
    }
  });
});

it('names weeks and months', () => {
  expect(bucketLabel('2026-12-28', 'week')).toBe('28.12');
  expect(bucketName('2026-12-28', 'week')).toBe('28.12–03.01');
  expect(bucketLabel('2026-12-01', 'month')).toBe('gru');
  expect(bucketName('2026-12-01', 'month')).toBe('grudzień 2026');
});
