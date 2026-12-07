import React from 'react';
import { Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { useExpense } from '../../contexts/ExpenseContext';
import styles from './NetWorth.module.scss';

const getTransactionDate = (transaction) => new Date(transaction.dateISO || transaction.date);

const formatCurrency = (value) => `${value.toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})}\u20ac`;

const getPercentChange = (current, previous) => {
  if (previous === 0) {
    return current === 0 ? 0 : 100;
  }

  return ((current - previous) / previous) * 100;
};

const formatPercentChange = (value) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`;

const categoryAliases = {
  Utilities: 'Bills',
  'Food & Dining': 'Food',
  Transportation: 'Transport'
};

const categoryColors = {
  Bills: '#FF6B35',
  Baby: '#FF8FAD',
  House: '#FFD700',
  Entertainment: '#00D9FF',
  Food: '#10B981',
  Transport: '#6366F1',
  Slava: '#EC4899',
  Savings: '#8B5CF6'
};

const getCategoryTotals = (transactions) => transactions.reduce((totals, transaction) => {
  const amount = Math.abs(Number(transaction.amount));
  if (transaction.type !== 'expense' || !Number.isFinite(amount) || amount <= 0) {
    return totals;
  }

  const rawCategory = typeof transaction.category === 'string'
    ? transaction.category.trim()
    : '';
  const category = categoryAliases[rawCategory] || rawCategory || 'Other';
  totals.set(category, (totals.get(category) || 0) + amount);
  return totals;
}, new Map());

const getTopExpenseCategories = (currentTransactions, allTransactions, now) => {
  const currentMonthTotals = getCategoryTotals(currentTransactions.filter(transaction => {
    const date = getTransactionDate(transaction);
    return !Number.isNaN(date.getTime())
      && date.getMonth() === now.getMonth()
      && date.getFullYear() === now.getFullYear();
  }));

  if (currentMonthTotals.size > 0) {
    return [...currentMonthTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }

  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousMonthGroups = new Map();

  allTransactions.forEach(transaction => {
    const date = getTransactionDate(transaction);
    const amount = Math.abs(Number(transaction.amount));
    if (transaction.type !== 'expense'
      || !Number.isFinite(amount)
      || amount <= 0
      || Number.isNaN(date.getTime())
      || date >= currentMonthStart) {
      return;
    }

    const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
    const monthKey = `${monthStart.getFullYear()}-${monthStart.getMonth()}`;
    if (!previousMonthGroups.has(monthKey)) {
      previousMonthGroups.set(monthKey, { monthStart, totals: new Map() });
    }

    const rawCategory = typeof transaction.category === 'string'
      ? transaction.category.trim()
      : '';
    const category = categoryAliases[rawCategory] || rawCategory || 'Other';
    const totals = previousMonthGroups.get(monthKey).totals;
    totals.set(category, (totals.get(category) || 0) + amount);
  });

  const mostRecentMonth = [...previousMonthGroups.values()]
    .sort((a, b) => b.monthStart - a.monthStart)[0];

  return mostRecentMonth
    ? [...mostRecentMonth.totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    : [];
};

function NetWorth() {
  const { expenseData, summary } = useExpense();
  const allTransactions = expenseData.allTransactions || expenseData.transactions || [];
  const activeTransactions = expenseData.transactions || [];
  const now = new Date();
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousMonthIndex = previousMonth.getMonth();
  const previousMonthYear = previousMonth.getFullYear();
  const totals = allTransactions.reduce((acc, transaction) => {
    const amount = Math.abs(Number(transaction.amount) || 0);
    const isIncome = transaction.type === 'income';
    if (!isIncome && transaction.type !== 'expense') {
      return acc;
    }

    const transactionDate = getTransactionDate(transaction);
    const hasValidDate = !Number.isNaN(transactionDate.getTime());
    const isPreviousMonth = hasValidDate
      && transactionDate.getMonth() === previousMonthIndex
      && transactionDate.getFullYear() === previousMonthYear;
    if (hasValidDate) {
      const monthKey = `${transactionDate.getFullYear()}-${transactionDate.getMonth()}`;
      const monthTotals = acc.monthlyNetTotals[monthKey] || { income: 0, spending: 0 };

      if (isIncome) {
        monthTotals.income += amount;
        if (isPreviousMonth) {
          acc.previousMonthIncome += amount;
        }
      } else {
        monthTotals.spending += amount;

        if (isPreviousMonth) {
          acc.previousMonthExpenses += amount;
        }
      }

      acc.monthlyNetTotals[monthKey] = monthTotals;
    }

    return acc;
  }, {
    monthlyNetTotals: {},
    previousMonthIncome: 0,
    previousMonthExpenses: 0
  });

  const netWorth = Object.values(totals.monthlyNetTotals).reduce(
    (sum, monthTotals) => sum + monthTotals.income - monthTotals.spending,
    0
  );
  const currentMonthIncome = summary.totalIncome;
  const currentMonthExpenses = summary.totalExpenses;
  const currentMonthProfit = currentMonthIncome - currentMonthExpenses;
  const previousMonthProfit = totals.previousMonthIncome - totals.previousMonthExpenses;
  const expenseChange = getPercentChange(currentMonthExpenses, totals.previousMonthExpenses);
  const growthRate = getPercentChange(currentMonthProfit, previousMonthProfit);
  const isProfitPositive = currentMonthProfit >= 0;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - now.getDate() + 1;
  const percentIncomeSpent = currentMonthIncome > 0
    ? (currentMonthExpenses / currentMonthIncome) * 100
    : null;
  const progressPercent = percentIncomeSpent === null
    ? (currentMonthExpenses > 0 ? 100 : 0)
    : Math.min(percentIncomeSpent, 100);
  const expenseCategories = getTopExpenseCategories(activeTransactions, allTransactions, now);

  return (
    <section className={styles.netWorthCard} aria-label="Net worth summary">
      <article className={`${styles.metricCard} ${styles.incomeCard}`}>
        <header className={styles.metricHeader}>
          <span className={styles.metricLabel}>Money Left</span>
          <span className={`${styles.metricIcon} ${isProfitPositive ? '' : styles.expenseIcon}`}>
            {isProfitPositive
              ? <TrendingUp aria-hidden="true" focusable="false" />
              : <TrendingDown aria-hidden="true" focusable="false" />}
          </span>
        </header>
        <div className={`${styles.metricValue} ${isProfitPositive ? styles.incomeValue : styles.expenseValue}`}>
          {formatCurrency(currentMonthProfit)}
        </div>
        <span className={styles.progressLabel}>
          {percentIncomeSpent === null
            ? (currentMonthExpenses > 0 ? 'No income recorded' : '0% of income spent')
            : `${Math.round(percentIncomeSpent)}% of income spent`}
        </span>
        <div
          className={styles.progressTrack}
          role="progressbar"
          aria-label="Income spent"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={Math.round(progressPercent)}
          aria-valuetext={percentIncomeSpent === null
            ? 'No income recorded'
            : `${Math.round(percentIncomeSpent)}% of income spent`}
        >
          <span className={styles.progressFill} style={{ width: `${progressPercent}%` }} />
        </div>
        <footer className={styles.moneyLeftStats}>
          <div>
            <span>Income</span>
            <strong>{formatCurrency(currentMonthIncome)}</strong>
          </div>
          <div>
            <span>Spent</span>
            <strong>{formatCurrency(currentMonthExpenses)}</strong>
          </div>
          <div>
            <span>Days left</span>
            <strong>{daysLeft}</strong>
          </div>
        </footer>
      </article>

      <article className={`${styles.metricCard} ${styles.expenseCard}`}>
        <header className={styles.metricHeader}>
          <span className={styles.metricLabel}>Total Expenses</span>
          <span className={`${styles.metricIcon} ${styles.expenseIcon}`}>
            <TrendingDown aria-hidden="true" focusable="false" />
          </span>
        </header>
        <div className={`${styles.metricValue} ${styles.expenseValue}`}>
          {formatCurrency(currentMonthExpenses)}
        </div>
        <span className={`${styles.metricChange} ${styles.expenseTrend}`}>
          {formatPercentChange(expenseChange)} vs last month
        </span>
        <ul className={styles.expenseCategoryList} aria-label="Top expense categories">
          {expenseCategories.length > 0 ? expenseCategories.map(([category, amount]) => (
            <li className={styles.expenseCategory} key={category}>
              <span
                className={styles.categoryDot}
                style={{ backgroundColor: categoryColors[category] || '#F2A93B' }}
                aria-hidden="true"
              />
              <span className={styles.categoryName}>{category}</span>
              <strong className={styles.categoryAmount}>{formatCurrency(amount)}</strong>
            </li>
          )) : (
            <li className={styles.noExpenseCategories}>No expense categories yet</li>
          )}
        </ul>
      </article>

      <article className={styles.netWorthStrip}>
        <div className={styles.netWorthSummary}>
          <div className={styles.netWorthIcon}>
            <Landmark aria-hidden="true" focusable="false" />
          </div>
          <div>
            <span className={styles.stripLabel}>Current Net Worth</span>
            <div className={styles.stripValue}>{formatCurrency(netWorth)}</div>
          </div>
        </div>

        <div className={styles.stripStats}>
          <div className={styles.stripStat}>
            <span className={styles.stripLabel}>Growth Rate</span>
            <strong className={growthRate >= 0 ? styles.positive : styles.negative}>
              {formatPercentChange(growthRate)} MoM
            </strong>
          </div>
          <div className={styles.stripStat}>
            <span className={styles.stripLabel}>Total Income</span>
            <strong className={styles.positive}>
              {formatCurrency(currentMonthIncome)}
            </strong>
          </div>
        </div>
      </article>
    </section>
  );
}

export default NetWorth;
