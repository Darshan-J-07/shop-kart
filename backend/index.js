const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI;

const customerRoutes = require("./routes/customer.routes");
const productRoutes = require("./routes/product.routes");
const wishlistRoutes = require("./routes/wishlist.routes");
const cartRoutes = require("./routes/cart.routes");
const orderRoutes = require("./routes/order.routes");

const app = express();

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "https://sst-mern-lab-project.vercel.app",
  process.env.CLIENT_URL
].filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Serverless & Standalone Database Connection Middleware
let dbConnectionPromise = null;

const ensureDbConnection = async (req, res, next) => {
  if (req.path === "/") return next();
  if (mongoose.connection.readyState === 1) return next();
  if (!MONGODB_URI) return res.status(503).json({ success: false, message: "Database configuration is unavailable" });
  try {
    if (!dbConnectionPromise) {
      dbConnectionPromise = mongoose.connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 6000
      });
    }
    await dbConnectionPromise;
    next();
  } catch (err) {
    dbConnectionPromise = null;
    console.error("MongoDB connection failed:", err.name);
    return res.status(503).json({ success: false, message: "Database is unavailable" });
  }
};

app.use(ensureDbConnection);

// Base API Health Check
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "ShopKart Backend REST API is running"
  });
});

// API Routes
app.use("/customers", customerRoutes);
app.use("/users", customerRoutes);
app.use("/products", productRoutes);
app.use("/wishlist", wishlistRoutes);
app.use("/cart", cartRoutes);
app.use("/orders", orderRoutes);

// 404 Handler for undefined routes
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Error:", err.stack);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal Server Error"
  });
});

const PORT = process.env.PORT || 5000;
if (require.main === module && !process.env.VERCEL) {
  if (!MONGODB_URI) {
    console.error("Set MONGODB_URI before starting ShopKart.");
    process.exitCode = 1;
  } else {
    app.listen(PORT, "0.0.0.0", () => console.log("ShopKart API listening on port", PORT));
  }
}

module.exports = app;
module.exports.app = app;
module.exports.mongoose = mongoose;
