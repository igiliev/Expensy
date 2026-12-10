export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  let quoteOpen = false;
  const delimiterCounts = { ',': 0, ';': 0, '\t': 0 };

  for (let index = 0; index < firstLine.length; index += 1) {
    const character = firstLine[index];
    if (character === '"') {
      if (quoteOpen && firstLine[index + 1] === '"') {
        index += 1;
      } else {
        quoteOpen = !quoteOpen;
      }
    } else if (!quoteOpen && Object.prototype.hasOwnProperty.call(delimiterCounts, character)) {
      delimiterCounts[character] += 1;
    }
  }

  const delimiter = Object.entries(delimiterCounts).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  quoteOpen = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (character === '"') {
      if (quoteOpen && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoteOpen = !quoteOpen;
      }
    } else if (character === delimiter && !quoteOpen) {
      row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoteOpen) {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      if (row.some(value => value.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }

  row.push(cell);
  if (row.some(value => value.trim() !== '')) rows.push(row);
  return rows;
}

export function detectCsvColumns(headers) {
  const find = (patterns) => headers.findIndex(header => {
    const normalized = header.toLowerCase().replace(/[_-]+/g, ' ').trim();
    return patterns.some(pattern => pattern.test(normalized));
  });

  const debit = find([/\bdebit\b/, /withdrawal/, /money out/, /paid out/]);
  const credit = find([/\bcredit\b/, /deposit/, /money in/, /paid in/]);
  const amount = find([/^amount$/, /transaction amount/, /^value$/]);

  return {
    date: find([/^date$/, /transaction date/, /posting date/, /posted date/, /booking date/, /value date/]),
    description: find([/^description$/, /merchant/, /payee/, /details/, /narrative/, /^transaction$/]),
    amount,
    debit,
    credit,
    type: find([/^type$/, /transaction type/]),
    category: find([/^category$/, /transaction category/]),
    amountMode: debit >= 0 && credit >= 0 ? 'separate' : 'signed'
  };
}

export function normalizeMerchant(description) {
  const genericWords = new Set([
    'atm', 'card', 'cash', 'credit', 'debit', 'payment', 'pos', 'purchase',
    'terminal', 'transaction', 'transfer', 'withdrawal'
  ]);
  const merchantKey = description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b\d+\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(word => word && !genericWords.has(word))
    .join(' ')
    .slice(0, 200);

  return merchantKey.length >= 4 ? merchantKey : '';
}

export function parseAmount(value) {
  let amount = String(value ?? '').trim();
  if (!amount) return NaN;

  const isParenthesized = amount.startsWith('(') && amount.endsWith(')');
  amount = amount
    .replace(/−/g, '-')
    .replace(/[()]/g, '')
    .replace(/[^\d,.-]/g, '')
    .replace(/(?!^)-/g, '');

  const commaIndex = amount.lastIndexOf(',');
  const dotIndex = amount.lastIndexOf('.');
  if (commaIndex >= 0 && dotIndex >= 0) {
    if (commaIndex > dotIndex) {
      amount = amount.replace(/\./g, '').replace(',', '.');
    } else {
      amount = amount.replace(/,/g, '');
    }
  } else if (commaIndex >= 0) {
    const decimalDigits = amount.length - commaIndex - 1;
    amount = decimalDigits === 2
      ? amount.replace(',', '.')
      : amount.replace(/,/g, '');
  }

  const parsed = Number(amount);
  if (!Number.isFinite(parsed)) return NaN;
  return isParenthesized ? -Math.abs(parsed) : parsed;
}

export function parseTransactionDate(value, format = 'auto') {
  const raw = String(value ?? '').trim();
  if (!raw) return { dateISO: null, error: 'Date is blank' };

  const isoDate = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/);
  if (isoDate) {
    const [, year, month, day] = isoDate;
    return makeLocalDate(Number(year), Number(month), Number(day));
  }

  const numericDate = raw.match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (numericDate) {
    const [, first, second, third] = numericDate;
    let year;
    let month;
    let day;

    if (first.length === 4) {
      year = Number(first);
      month = Number(second);
      day = Number(third);
    } else {
      year = Number(third);
      if (year < 100) year += 2000;

      if (format === 'dmy') {
        day = Number(first);
        month = Number(second);
      } else if (format === 'mdy') {
        month = Number(first);
        day = Number(second);
      } else if (Number(first) > 12) {
        day = Number(first);
        month = Number(second);
      } else if (Number(second) > 12) {
        month = Number(first);
        day = Number(second);
      } else if (Number(first) === Number(second)) {
        day = Number(first);
        month = Number(second);
      } else {
        return { dateISO: null, error: 'Choose whether dates use day/month or month/day order' };
      }
    }

    return makeLocalDate(year, month, day);
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return { dateISO: null, error: 'Date format is not recognized' };
  }
  return { dateISO: parsed.toISOString(), error: null };
}

function makeLocalDate(year, month, day) {
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { dateISO: null, error: 'Date is not valid' };
  }
  return { dateISO: date.toISOString(), error: null };
}
