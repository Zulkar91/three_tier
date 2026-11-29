const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema(
  { name: { type: String, required: true, maxlength: 200 } },
  { timestamps: true },
);

module.exports = mongoose.model('Item', itemSchema);
