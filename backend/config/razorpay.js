const Razorpay = require("razorpay");

module.exports = {
  orders: {
    create(options) {
      const { RAZORPAY_KEY_ID: key_id, RAZORPAY_KEY_SECRET: key_secret } = process.env;
      if (!key_id || !key_secret) throw new Error("Razorpay is not configured");
      return new Razorpay({ key_id, key_secret }).orders.create(options);
    }
  }
};
