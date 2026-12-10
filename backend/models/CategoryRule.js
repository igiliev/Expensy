const mongoose = require('mongoose');

const categoryRuleSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  transactionType: {
    type: String,
    enum: ['income', 'expense'],
    required: true
  },
  merchantKey: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  category: {
    type: String,
    required: true,
    trim: true
  }
}, {
  timestamps: true
});

categoryRuleSchema.index({ user: 1, transactionType: 1, merchantKey: 1 }, { unique: true });

module.exports = mongoose.model('CategoryRule', categoryRuleSchema);
