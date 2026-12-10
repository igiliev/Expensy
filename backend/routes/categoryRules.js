const express = require('express');
const CategoryRule = require('../models/CategoryRule');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    const rules = await CategoryRule.find({ user: req.user._id })
      .select('transactionType merchantKey category')
      .lean();

    res.json({ success: true, data: rules });
  } catch (error) {
    console.error('Get category rules error:', error);
    res.status(500).json({ success: false, message: 'Server error while fetching category rules' });
  }
});

router.put('/', auth, async (req, res) => {
  try {
    const { rules } = req.body;
    if (!Array.isArray(rules) || rules.length > 1000) {
      return res.status(400).json({ success: false, message: 'Provide up to 1000 category rules' });
    }

    const validRules = rules.filter(rule =>
      rule
      && ['income', 'expense'].includes(rule.transactionType)
      && typeof rule.merchantKey === 'string'
      && rule.merchantKey.trim().length > 0
      && rule.merchantKey.trim().length <= 200
      && typeof rule.category === 'string'
      && rule.category.trim().length > 0
      && rule.category.trim().length <= 100
    );

    if (validRules.length !== rules.length) {
      return res.status(400).json({ success: false, message: 'One or more category rules are invalid' });
    }

    if (rules.length > 0) {
      const operations = validRules.map(rule => ({
        updateOne: {
          filter: {
            user: req.user._id,
            transactionType: rule.transactionType,
            merchantKey: rule.merchantKey.trim().toLowerCase()
          },
          update: { $set: { category: rule.category.trim() } },
          upsert: true
        }
      }));

      await CategoryRule.bulkWrite(operations);
    }

    res.json({ success: true, message: 'Category rules saved', count: rules.length });
  } catch (error) {
    console.error('Save category rules error:', error);
    res.status(500).json({ success: false, message: 'Server error while saving category rules' });
  }
});

module.exports = router;
