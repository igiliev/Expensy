export function getMonthlyPerformance(transactions, now = new Date()) {
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  let currentNet = 0;
  let previousNet = 0;

  transactions.forEach(transaction => {
    const date = new Date(transaction.dateISO || transaction.date);
    const amount = Math.abs(Number(transaction.amount));
    if (!Number.isFinite(amount) || Number.isNaN(date.getTime())) return;
    if (transaction.type !== 'income' && transaction.type !== 'expense') return;

    const netAmount = transaction.type === 'income' ? amount : -amount;
    if (date >= currentMonthStart && date < nextMonthStart) {
      currentNet += netAmount;
    } else if (date >= previousMonthStart && date < currentMonthStart) {
      previousNet += netAmount;
    }
  });

  if (previousNet === 0) {
    return currentNet === 0
      ? 'Your performance is unchanged this month.'
      : 'Your performance comparison is unavailable because last month’s net income was zero.';
  }

  // An absolute baseline keeps improvements positive when last month was a loss.
  const change = ((currentNet - previousNet) / Math.abs(previousNet)) * 100;
  const percent = Math.abs(change).toFixed(1);
  if (percent === '0.0') return 'Your performance is unchanged this month.';
  return `Your performance is ${change > 0 ? 'up' : 'down'} ${percent}% this month.`;
}
