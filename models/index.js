"use strict";
const mongoose = require("mongoose");
const { Schema } = mongoose;
const opts = { timestamps: true, strict: "throw" };
const User = mongoose.model(
  "User",
  new Schema(
    {
      name: { type: String, required: true, maxlength: 100 },
      email: { type: String, required: true, unique: true, maxlength: 254 },
      passwordHash: { type: String, required: true, select: false },
    },
    opts,
  ),
);
const Product = mongoose.model(
  "Product",
  new Schema(
    {
      name: { type: String, required: true },
      description: { type: String, default: "" },
      price: { type: Number, required: true, min: 0.01 },
      category: { type: String, required: true },
      inStock: { type: Boolean, default: true },
      stockQuantity: { type: Number, default: 99, min: 0, max: 999999 },
      imageCount: { type: Number, default: 1 },
      images: {
        type: [String],
        required: true,
        validate: (v) => v.length >= 1 && v.length <= 5,
      },
    },
    opts,
  ),
);
const Settings = mongoose.model(
  "Settings",
  new Schema(
    {
      _id: { type: String, default: "store" },
      cardNumber: { type: String, default: "" },
      recipient: { type: String, default: "" },
      codPrepayment: { type: Number, default: 200, min: 0 },
      phone: { type: String, default: "" },
      telegram: { type: String, default: "" },
      viber: { type: String, default: "" },
      hint: {
        type: String,
        default:
          "Надішліть знімок квитанції про оплату на цей номер телефону, зазначивши номер вашого замовлення.",
      },
    },
    opts,
  ),
);
const Counter = mongoose.model(
  "Counter",
  new Schema(
    { _id: String, seq: { type: Number, default: 1000 } },
    { versionKey: false },
  ),
);
const Order = mongoose.model(
  "Order",
  new Schema(
    {
      number: { type: String, unique: true, required: true },
      requestKey: { type: String, unique: true, required: true },
      fingerprint: { type: String, required: true },
      userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
      customer: { name: String, phone: String },
      delivery: {
        service: String,
        region: String,
        city: String,
        cityRef: String,
        warehouse: String,
        warehouseRef: String,
        postalCode: String,
        manual: Boolean,
      },
      items: [
        {
          _id: false,
          productId: Schema.Types.ObjectId,
          name: String,
          price: Number,
          qty: Number,
        },
      ],
      paymentMethod: { type: String, enum: ["full", "cod"] },
      stockReserved: { type: Boolean, default: false },
      totalAmount: Number,
      prepaymentAmount: Number,
      codAmount: Number,
      paymentDetails: {
        cardNumber: String,
        recipient: String,
        phone: String,
        telegram: String,
        viber: String,
        hint: String,
      },
      status: {
        type: String,
        enum: ["pending", "paid", "shipped", "cancelled"],
        default: "pending",
      },
    },
    opts,
  ),
);
Order.schema.index({ createdAt: -1 });
Order.schema.index({ userId: 1, createdAt: -1 });
module.exports = { Product, Settings, Counter, Order, User };
