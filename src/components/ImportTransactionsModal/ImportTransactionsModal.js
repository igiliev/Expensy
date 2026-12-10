import React, { useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useExpense } from '../../contexts/ExpenseContext';
import { normalizeMerchant, parseAmount, parseCsv, parseTransactionDate } from '../../utils/bankCsv';
import { renderCategoryIcon } from '../../utils/categoryIcons';
import styles from './ImportTransactionsModal.module.scss';

const INCOME_CATEGORIES = ['Salary', 'Other'];

const normalizeHeader = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase();

const detectBankColumns = headers => {
  const find = match => headers.findIndex(header => match(normalizeHeader(header)));
  const recipientColumn = find(header => header.includes('наредител') || header.includes('получател'));
  return {
    date: find(header => header === 'дата' || header === 'date' || header.includes('transaction date')),
    description: recipientColumn >= 0
      ? recipientColumn
      : find(header => header === 'основание' || header === 'описание' || header.includes('description') || header.includes('details')),
    debit: find(header => header.includes('дебит') || /^debit(?:\s|$)/.test(header)),
    credit: find(header => header.includes('кредит') || /^credit(?:\s|$)/.test(header)),
    category: find(header => header === 'категория' || header === 'category')
  };
};

const getCanonicalCategory = (value, options) => {
  const normalized = String(value || '').trim().toLowerCase();
  return options.find(category => category.toLowerCase() === normalized) || null;
};

const formatCurrency = amount => `${Math.abs(amount).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})} €`;

function ImportTransactionsModal({ isOpen, onClose }) {
  const { apiRequest } = useAuth();
  const { expenseData, importTransactions } = useExpense();
  const fileInputRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [entries, setEntries] = useState([]);
  const [activeCategoryId, setActiveCategoryId] = useState(null);
  const [skippedRows, setSkippedRows] = useState([]);
  const [skipInvalidRows, setSkipInvalidRows] = useState(false);
  const [stage, setStage] = useState('file');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const [savedRuleCount, setSavedRuleCount] = useState(0);

  const expenseCategories = (expenseData.categories || []).map(category => category.name);
  const categoriesFor = type => type === 'income' ? INCOME_CATEGORIES : expenseCategories;
  const categoryIdFor = name => {
    const category = (expenseData.categories || []).find(item => item.name === name);
    if (category) return category.id;
    return name === 'Salary' ? 'salary' : name === 'Other' ? 'other-income' : undefined;
  };

  const reset = () => {
    setFileName('');
    setEntries([]);
    setActiveCategoryId(null);
    setSkippedRows([]);
    setSkipInvalidRows(false);
    setStage('file');
    setError('');
    setNotice('');
    setBusy(false);
    setImportedCount(0);
    setSavedRuleCount(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFile = async event => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError('');
    setNotice('');
    setFileName(file.name);
    setEntries([]);
    setActiveCategoryId(null);
    setSkippedRows([]);
    setSkipInvalidRows(false);

    if (file.size > 10 * 1024 * 1024) {
      setError('This CSV is larger than 10 MB. Export a smaller date range and try again.');
      return;
    }

    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) {
        setError('This CSV needs a header row and at least one transaction.');
        return;
      }

      const headers = parsed[0].map(header => header.trim());
      const columns = detectBankColumns(headers);
      const requiredColumns = [
        ['Дата', columns.date],
        ['Основание', columns.description],
        ['Дебит EUR', columns.debit],
        ['Кредит EUR', columns.credit]
      ];
      const missingColumns = requiredColumns.filter(([, index]) => index < 0).map(([name]) => name);
      if (missingColumns.length > 0) {
        setError(`Could not find ${missingColumns.join(', ')} in this file. Export the transactions CSV from your bank and try again.`);
        return;
      }

      let rules = [];
      try {
        const response = await apiRequest('/api/category-rules');
        rules = response.data || [];
      } catch (ruleError) {
        setNotice('Saved merchant categories could not be loaded. You can still choose categories for this import.');
      }

      const rulesByMerchant = new Map(
        rules.map(rule => [`${rule.transactionType}:${rule.merchantKey}`, rule.category])
      );
      const validEntries = [];
      const invalidRows = [];

      parsed.slice(1).forEach((row, index) => {
        if (!row.some(value => String(value || '').trim() !== '')) return;
        const rowNumber = index + 2;
        const dateResult = parseTransactionDate(row[columns.date], 'dmy');
        const description = String(row[columns.description] || '').trim();
        const debitRaw = String(row[columns.debit] || '').trim();
        const creditRaw = String(row[columns.credit] || '').trim();
        const debit = debitRaw ? parseAmount(debitRaw) : 0;
        const credit = creditRaw ? parseAmount(creditRaw) : 0;
        let issue = dateResult.error;
        let type = null;
        let amount = 0;

        if (!issue && !description) issue = 'Description is blank';
        if (!issue && (!Number.isFinite(debit) || !Number.isFinite(credit))) {
          issue = 'Debit or credit amount is not a number';
        }
        if (!issue && Math.abs(debit) > 0 && Math.abs(credit) > 0) {
          issue = 'Both debit and credit have values';
        }
        if (!issue && Math.abs(debit) > 0) {
          type = 'expense';
          amount = Math.abs(debit);
        } else if (!issue && Math.abs(credit) > 0) {
          type = 'income';
          amount = Math.abs(credit);
        } else if (!issue) {
          issue = 'Debit and credit are both zero';
        }

        if (issue) {
          invalidRows.push({ rowNumber, issue });
          return;
        }

        const merchantKey = normalizeMerchant(description);
        const categoryOptions = categoriesFor(type);
        const sourceCategory = columns.category >= 0
          ? getCanonicalCategory(row[columns.category], categoryOptions)
          : null;
        const savedCategory = getCanonicalCategory(
          rulesByMerchant.get(`${type}:${merchantKey}`),
          categoryOptions
        );
        const category = sourceCategory || savedCategory;

        validEntries.push({
          id: `${rowNumber}-${index}`,
          rowNumber,
          dateISO: dateResult.dateISO,
          description,
          amount,
          type,
          merchantKey,
          category,
          categorySource: sourceCategory ? 'csv' : savedCategory ? 'rule' : null
        });
      });

      if (validEntries.length === 0) {
        setSkippedRows(invalidRows);
        setError('No readable transactions were found. Check the date, description, debit, and credit columns in your CSV.');
        return;
      }
      if (validEntries.length > 1000) {
        setError('This file has more than 1,000 valid transactions. Export a smaller date range and import it in parts.');
        return;
      }

      setEntries(validEntries);
      setActiveCategoryId(validEntries.find(entry => !entry.category)?.id || null);
      setSkippedRows(invalidRows);
      setStage('review');
    } catch (fileError) {
      setError(`Could not read the CSV file: ${fileError.message}`);
    }
  };

  const setCategory = (entryId, category) => {
    const updatedEntries = entries.map(entry => entry.id === entryId
      ? { ...entry, category, categorySource: 'user' }
      : entry);
    setEntries(updatedEntries);
    setActiveCategoryId(updatedEntries.find(entry => !entry.category)?.id || null);
  };

  const importReviewedTransactions = async () => {
    const unresolved = entries.filter(entry => !entry.category);
    if (unresolved.length > 0) {
      setError(`Choose a category for all ${unresolved.length} remaining transactions first.`);
      return;
    }
    if (skippedRows.length > 0 && !skipInvalidRows) {
      setError('Confirm that you want to import the readable transactions and leave out the unreadable rows.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const rulesToSave = new Map();
      entries.filter(entry => entry.categorySource === 'user' && entry.merchantKey).forEach(entry => {
        rulesToSave.set(`${entry.type}:${entry.merchantKey}`, {
          transactionType: entry.type,
          merchantKey: entry.merchantKey,
          category: entry.category
        });
      });

      if (rulesToSave.size > 0) {
        await apiRequest('/api/category-rules', {
          method: 'PUT',
          body: JSON.stringify({ rules: [...rulesToSave.values()] })
        });
      }

      const imported = await importTransactions(entries.map(({ dateISO, description, amount, type, category }) => ({
        dateISO,
        description,
        amount,
        type,
        category
      })));
      setImportedCount(imported.length);
      setSavedRuleCount(rulesToSave.size);
      setStage('complete');
    } catch (importError) {
      setError(importError.message || 'Import failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  const unresolvedCount = entries.filter(entry => !entry.category).length;
  const autoAssignedCount = entries.length - unresolvedCount;

  return (
    <dialog className={styles.modalOverlay} open aria-modal="true" aria-labelledby="import-transactions-title">
      <article className={styles.modalContent}>
        <header className={styles.modalHeader}>
          <div>
            <h2 id="import-transactions-title">Import bank transactions</h2>
            <p>Add transactions from your bank CSV. Expensy reads the date, description, debit, and credit columns for you.</p>
          </div>
          <button type="button" className={styles.closeButton} onClick={handleClose} aria-label="Close import dialog">×</button>
        </header>

        {stage === 'file' && (
          <section className={styles.modalBody}>
            <p className={styles.fileIntro}>Choose the CSV exported from your bank. Debits are treated as spending; credits are treated as income.</p>
            <label className={styles.fileLabel} htmlFor="bank-csv-file">Bank CSV file</label>
            <input
              ref={fileInputRef}
              id="bank-csv-file"
              className={styles.fileInput}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFile}
            />
            {fileName && <p className={styles.fileSummary}>{fileName}</p>}
          </section>
        )}

        {stage === 'review' && (
          <section className={styles.modalBody}>
            <p className={styles.fileSummary}>{fileName} · {entries.length} transactions found</p>
            <p className={styles.stageSummary}>
              {unresolvedCount > 0
                ? `Choose a category for ${unresolvedCount} transaction${unresolvedCount === 1 ? '' : 's'}.`
                : `${autoAssignedCount} transaction${autoAssignedCount === 1 ? '' : 's'} already matched a category.`}
              {' '}Income and spending were identified from the credit and debit columns.
            </p>

            <div className={styles.reviewList}>
              {entries.map(entry => (
                <article className={`${styles.transactionItem} ${activeCategoryId === entry.id ? styles.transactionItemActive : ''}`} key={entry.id}>
                  <div className={styles.transactionDetails}>
                    <strong title={entry.description}>{entry.description}</strong>
                    <span>{new Date(entry.dateISO).toLocaleDateString()} · {entry.type === 'income' ? 'Income' : 'Expense'}</span>
                    <b className={entry.type === 'income' ? styles.incomeAmount : styles.expenseAmount}>
                      {entry.type === 'income' ? '+' : '−'}{formatCurrency(entry.amount)}
                    </b>
                  </div>
                  <details
                    className={`${styles.categoryPicker} ${activeCategoryId === entry.id ? styles.categoryPickerActive : ''}`}
                    open={entry.id === activeCategoryId}
                    onToggle={event => {
                      const isOpen = event.currentTarget.open;
                      setActiveCategoryId(current => isOpen
                        ? entry.id
                        : current === entry.id ? null : current);
                    }}
                  >
                    <summary className={entry.category ? styles.categorySelected : styles.categoryMissing}>
                      {entry.category && (
                        <span className={styles.selectedCategoryIcon}>
                          {renderCategoryIcon(entry.category, categoryIdFor(entry.category))}
                        </span>
                      )}
                      {entry.category || (activeCategoryId === entry.id ? 'Choose a category for this transaction' : 'Choose category')}
                    </summary>
                    <div className={styles.categoryGrid}>
                      {categoriesFor(entry.type).map(category => (
                        <button
                          key={category}
                          type="button"
                          className={`${styles.categoryButton} ${entry.category === category ? styles.categoryButtonActive : ''}`}
                          aria-pressed={entry.category === category}
                          onClick={() => setCategory(entry.id, category)}
                        >
                          {renderCategoryIcon(category, categoryIdFor(category))}
                          <span>{category}</span>
                        </button>
                      ))}
                    </div>
                  </details>
                </article>
              ))}
            </div>

            {skippedRows.length > 0 && (
              <section className={styles.skippedRows} aria-label="Unreadable CSV rows">
                <h3>{skippedRows.length} rows could not be read</h3>
                <ul>
                  {skippedRows.slice(0, 10).map(row => <li key={row.rowNumber}>Row {row.rowNumber}: {row.issue}</li>)}
                </ul>
                {skippedRows.length > 10 && <p>and {skippedRows.length - 10} more</p>}
                <label>
                  <input type="checkbox" checked={skipInvalidRows} onChange={event => setSkipInvalidRows(event.target.checked)} />
                  Import the readable transactions and leave these rows out
                </label>
              </section>
            )}

            <div className={styles.actions}>
              <button type="button" className={styles.secondaryButton} onClick={() => { reset(); setStage('file'); }}>Choose a different CSV</button>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={busy || unresolvedCount > 0 || (skippedRows.length > 0 && !skipInvalidRows)}
                onClick={importReviewedTransactions}
              >
                {busy ? 'Importing…' : `Import ${entries.length} transactions`}
              </button>
            </div>
          </section>
        )}

        {stage === 'complete' && (
          <section className={styles.modalBody}>
            <div className={styles.completeMessage}>
              <h3>Import complete</h3>
              <p>{importedCount} transactions added to your account.</p>
              <p>{savedRuleCount} merchant {savedRuleCount === 1 ? 'category' : 'categories'} remembered for future imports.</p>
            </div>
            <button type="button" className={styles.primaryButton} onClick={handleClose}>Done</button>
          </section>
        )}

        {notice && <p className={styles.noticeMessage} role="status">{notice}</p>}
        {error && <p className={styles.errorMessage} role="alert">{error}</p>}
      </article>
    </dialog>
  );
}

export default ImportTransactionsModal;
