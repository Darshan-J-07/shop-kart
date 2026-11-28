const express = require("express");
const router = express.Router();
const {
  createPaymentOrder,
  verifyPayment,
  getUserOrders,
  getOrderById
} = require("../controllers/order.controller");
const protect = require("../middlewares/auth.middleware");

// All order routes require authentication
router.use(protect);

router.post("/create-payment-order", createPaymentOrder);
router.post("/verify-payment", verifyPayment);
router.get("/", getUserOrders);
router.get("/:id", getOrderById);
router.patch("/:id/status", (_req, res) => res.status(403).json({ success: false, message: "Customers cannot update order status" }));

module.exports = router;
