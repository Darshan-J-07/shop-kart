const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/order.model");
const Customer = require("../models/customer.model");
const Product = require("../models/product.model");
const razorpay = require("../config/razorpay");

/**
 * @desc    Validate cart, calculate total, create ShopKart order & Razorpay payment order
 * @route   POST /orders/create-payment-order
 * @access  Private
 */
const createPaymentOrder = async (req, res) => {
  try {
    const { shippingAddress } = req.body;

    // Address validation
    if (!shippingAddress) {
      return res.status(400).json({
        success: false,
        message: "Shipping address is required"
      });
    }

    const { fullName, phone, addressLine1, city, state, pincode } = shippingAddress;

    if ([fullName, phone, addressLine1, city, state, pincode].some(
      (field) => typeof field !== "string" || !field.trim() || field.length > 240
    )) {
      return res.status(400).json({
        success: false,
        message: "All shipping address fields are required and cannot be empty"
      });
    }

    if (!/^\d{6}$/.test(pincode.trim())) {
      return res.status(400).json({
        success: false,
        message: "Pincode must contain exactly 6 digits"
      });
    }

    if (!/^\d{10}$/.test(phone.trim().replace(/[\s-]/g, ""))) {
      return res.status(400).json({
        success: false,
        message: "Phone number must be a valid 10-digit number"
      });
    }

    // Load customer cart with latest populated products
    const user = await Customer.findById(req.user._id);

    if (!user?.cart?.length) {
      return res.status(400).json({
        success: false,
        message: "Cart is empty"
      });
    }

    // Verify stock and build historical order snapshot
    const orderItems = [];
    let totalPaise = 0;

    for (const item of user.cart) {
      const product = await Product.findById(item.product);
      if (!product) {
        return res.status(400).json({
          success: false,
          message: "One or more products in cart no longer exist"
        });
      }

      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || product.stock < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${product.name}. Available: ${product.stock}, requested: ${item.quantity}`
        });
      }

      totalPaise += Math.round(product.price * 100) * item.quantity;

      orderItems.push({
        product: product._id,
        name: product.name,
        price: product.price,
        quantity: item.quantity,
        image: product.image
      });
    }

    if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
      return res.status(400).json({ success: false, message: "Invalid cart total" });
    }
    const serverTotalAmount = totalPaise / 100;
    const shopKartOrder = new Order({
      user: req.user._id,
      items: orderItems,
      shippingAddress: {
        fullName: fullName.trim(),
        phone: phone.trim(),
        addressLine1: addressLine1.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim()
      },
      totalAmount: serverTotalAmount,
      paymentStatus: "PENDING",
      status: "PENDING_PAYMENT"
    });

    try {
      const payment = await razorpay.orders.create({
        amount: totalPaise,
        currency: "INR",
        receipt: shopKartOrder._id.toString()
      });
      if (!payment?.id) throw new Error("Gateway order ID missing");
      shopKartOrder.razorpayOrderId = payment.id;
    } catch {
      return res.status(503).json({ success: false, message: "Payment gateway unavailable" });
    }
    await shopKartOrder.save();

    return res.status(201).json({
      success: true,
      shopKartOrderId: shopKartOrder._id,
      razorpayOrderId: shopKartOrder.razorpayOrderId,
      amount: totalPaise,
      totalAmount: serverTotalAmount,
      currency: "INR",
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error creating payment order"
    });
  }
};

/**
 * @desc    Verify Razorpay payment signature & confirm order
 * @route   POST /orders/verify-payment
 * @access  Private
 */
const verifyPayment = async (req, res) => {
  try {
    const { shopKartOrderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (typeof shopKartOrderId !== "string" || !mongoose.isObjectIdOrHexString(shopKartOrderId)
      || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Missing payment verification parameters"
      });
    }

    const order = await Order.findById(shopKartOrderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    if (String(order.user) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: "Access denied" });
    }
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) return res.status(503).json({ success: false, message: "Payment gateway unavailable" });
    if (typeof razorpay_payment_id !== "string" || typeof razorpay_signature !== "string"
      || !/^[a-f0-9]{64}$/i.test(razorpay_signature)
      || !order.razorpayOrderId || order.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: "Invalid payment signature" });
    }
    const expectedSignature = crypto.createHmac("sha256", secret)
      .update(order.razorpayOrderId + "|" + razorpay_payment_id).digest();
    if (!crypto.timingSafeEqual(expectedSignature, Buffer.from(razorpay_signature, "hex"))) {
      return res.status(400).json({ success: false, message: "Invalid payment signature" });
    }

    const claimed = await mongoose.connection.transaction(async (session) => {
      const paid = await Order.findOneAndUpdate(
        { _id: order._id, paymentStatus: "PENDING" },
        { paymentStatus: "PAID", status: "PLACED", razorpayPaymentId: razorpay_payment_id },
        { new: true, session }
      );
      if (!paid) return null;

      for (const item of paid.items) {
        const updated = await Product.updateOne(
          { _id: item.product, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
          { session }
        );
        if (!updated.modifiedCount) {
          const error = new Error("Stock changed before verification. Payment requires reconciliation.");
          error.statusCode = 409;
          throw error;
        }
      }

      const user = await Customer.findById(paid.user).session(session);
      if (!user) throw new Error("Checkout account is unavailable");
      const quantities = new Map(paid.items.map((item) => [String(item.product), item.quantity]));
      for (const item of user.cart) {
        item.quantity -= quantities.get(String(item.product)) || 0;
      }
      user.cart = user.cart.filter((item) => item.quantity > 0);
      await user.save({ session });
      return paid;
    });
    if (!claimed) return res.status(409).json({ success: false, message: "Payment is already recorded or order is no longer pending" });

    return res.status(200).json({
      success: true,
      message: "Payment verified successfully",
      order: claimed
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode === 409 ? error.message : "Server error verifying payment"
    });
  }
};

/**
 * @desc    Get authenticated user's order history
 * @route   GET /orders
 * @access  Private
 */
const getUserOrders = async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Server error fetching orders"
    });
  }
};

/**
 * @desc    Get single order by ID
 * @route   GET /orders/:id
 * @access  Private
 */
const getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    // Verify user owns the order
    if (order.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Access denied - You do not own this order"
      });
    }

    return res.status(200).json({
      success: true,
      order
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: "Invalid order ID or server error"
    });
  }
};

module.exports = {
  createPaymentOrder,
  verifyPayment,
  getUserOrders,
  getOrderById
};
