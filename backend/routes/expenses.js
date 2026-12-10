const express = require('express');
const { body, validationResult } = require('express-validator');
const Expense = require('../models/Expense');
const auth = require('../middleware/auth');

const router = express.Router();

// Helper function to format expense for frontend
const formatExpenseForFrontend = (expense) => {
  return {
    id: expense._id,
    icon: expense.icon,
    iconBg: expense.type === 'income' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(0, 217, 255, 0.1)',
    name: expense.description,
    category: expense.category,
    dateISO: new Date(expense.date).toISOString(),
    date: new Date(expense.date).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    amount: expense.type === 'income' ? expense.amount : -expense.amount,
    type: expense.type
  };
};

// @route   GET /api/expenses
// @desc    Get paginated expenses for authenticated user
// @access  Private
router.get('/', auth, async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 100);
    const skip = (page - 1) * limit;

    // Get paginated expenses for the authenticated user, sorted by date (newest first)
    const expenses = await Expense.find({ user: req.user._id })
      .sort({ date: -1 })
      .limit(limit)
      .skip(skip)
      .lean();

    // Format expenses for frontend
    const formattedExpenses = expenses.map(formatExpenseForFrontend);

    res.json({
      success: true,
      data: formattedExpenses,
      pagination: {
        page,
        limit,
        count: formattedExpenses.length
      }
    });

  } catch (error) {
    console.error('Get expenses error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching expenses'
    });
  }
});

// @route   POST /api/expenses
// @desc    Add a new expense for authenticated user
// @access  Private
router.post('/', auth, [
  // Validation middleware
  body('type')
    .isIn(['income', 'expense'])
    .withMessage('Type must be either income or expense'),
  body('amount')
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be a positive number'),
  body('category')
    .notEmpty()
    .withMessage('Category is required'),
  body('description')
    .notEmpty()
    .trim()
    .withMessage('Description is required'),
  body('date')
    .optional()
    .isISO8601()
    .withMessage('Invalid date format')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { type, amount, category, description, date } = req.body;

    // Create new expense
    const expense = new Expense({
      user: req.user._id,
      type,
      amount,
      category,
      description,
      date: date ? new Date(date) : new Date()
    });

    await expense.save();

    // Format the saved expense for frontend response
    const formattedExpense = formatExpenseForFrontend(expense);

    res.status(201).json({
      success: true,
      message: 'Expense added successfully',
      data: formattedExpense
    });

  } catch (error) {
    console.error('Add expense error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while adding expense'
    });
  }
});

// @route   POST /api/expenses/import
// @desc    Import a batch of normalized transactions for authenticated user
// @access  Private
router.post('/import', auth, async (req, res) => {
  try {
    const { transactions } = req.body;
    if (!Array.isArray(transactions) || transactions.length === 0 || transactions.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Provide between 1 and 1000 transactions to import'
      });
    }

    const importedTransactions = [];
    for (let index = 0; index < transactions.length; index += 1) {
      const transaction = transactions[index];
      const amount = Number(transaction?.amount);
      const date = new Date(transaction?.date);
      const description = typeof transaction?.description === 'string'
        ? transaction.description.trim()
        : '';
      const category = typeof transaction?.category === 'string'
        ? transaction.category.trim()
        : '';

      if (!['income', 'expense'].includes(transaction?.type)
        || !Number.isFinite(amount)
        || amount <= 0
        || amount > Number.MAX_SAFE_INTEGER
        || !description
        || description.length > 500
        || !category
        || category.length > 100
        || Number.isNaN(date.getTime())) {
        return res.status(400).json({
          success: false,
          message: `Transaction ${index + 1} is invalid`
        });
      }

      importedTransactions.push({
        user: req.user._id,
        type: transaction.type,
        amount,
        category,
        description,
        date
      });
    }

    const savedTransactions = await Expense.insertMany(importedTransactions);
    res.status(201).json({
      success: true,
      message: `${savedTransactions.length} transactions imported`,
      data: savedTransactions.map(formatExpenseForFrontend)
    });
  } catch (error) {
    console.error('Import expenses error:', error);
    res.status(500).json({ success: false, message: 'Server error while importing expenses' });
  }
});

// @route   DELETE /api/expenses/:id
// @desc    Delete an expense by ID for authenticated user
// @access  Private
router.delete('/:id/?', auth, async (req, res) => {
  try {
    const { id } = req.params;

    // Validate ObjectId format
    if (!id.match(/^[0-9a-fA-F]{24}$/)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expense ID format'
      });
    }

    // Find and delete the expense (only if it belongs to the authenticated user)
    const deletedExpense = await Expense.findOneAndDelete({
      _id: id,
      user: req.user._id
    });

    if (!deletedExpense) {
      return res.status(404).json({
        success: false,
        message: 'Expense not found or you do not have permission to delete it'
      });
    }

    res.json({
      success: true,
      message: 'Expense deleted successfully',
      data: { deletedId: id }
    });

  } catch (error) {
    console.error('Delete expense error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting expense'
    });
  }
});

module.exports = router;







