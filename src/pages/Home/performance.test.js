import { getMonthlyPerformance } from './performance';

const now = new Date(2026, 0, 15);
const transaction = (date, type, amount) => ({ date, type, amount });

test('compares net income across the year boundary and excludes other months', () => {
  expect(getMonthlyPerformance([
    transaction('2025-12-10', 'income', 1000),
    transaction('2025-12-11', 'expense', 500),
    transaction('2026-01-10', 'income', 1200),
    transaction('2026-01-11', 'expense', 600),
    transaction('2025-11-10', 'income', 9000),
    transaction('2026-02-10', 'income', 9000),
  ], now)).toBe('Your performance is up 20.0% this month.');
});

test('reports a decline and an improvement from a loss correctly', () => {
  expect(getMonthlyPerformance([
    transaction('2025-12-10', 'income', 100),
    transaction('2026-01-10', 'income', 50),
  ], now)).toBe('Your performance is down 50.0% this month.');
  expect(getMonthlyPerformance([
    transaction('2025-12-10', 'expense', 100),
    transaction('2026-01-10', 'expense', 50),
  ], now)).toBe('Your performance is up 50.0% this month.');
});

test('handles zero baselines without inventing a percentage', () => {
  expect(getMonthlyPerformance([], now)).toBe('Your performance is unchanged this month.');
  expect(getMonthlyPerformance([
    transaction('2026-01-10', 'income', 100),
  ], now)).toContain('last month’s net income was zero');
});

test('uses dateISO and ignores invalid data', () => {
  expect(getMonthlyPerformance([
    { dateISO: '2025-12-10', date: 'invalid', type: 'income', amount: '100' },
    transaction('2026-01-10', 'income', 100),
    transaction('invalid', 'expense', 1000),
    transaction('2026-01-10', 'income', 'invalid'),
  ], now)).toBe('Your performance is unchanged this month.');
});
