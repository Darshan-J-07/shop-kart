require("dotenv").config();
const mongoose = require("mongoose");
const Product = require("./models/product.model");
const { initialProducts } = require("./controllers/product.controller");

async function seedDemo() {
  if (process.env.NODE_ENV !== "development" || !process.env.MONGODB_URI) {
    throw new Error("Configure a development MongoDB URI before seeding demo products.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const operations = initialProducts.map((product) => ({
      updateOne: {
        filter: { name: product.name },
        update: { $setOnInsert: product },
        upsert: true
      }
    }));
    const result = await Product.bulkWrite(operations);
    console.log("Demo products added:", result.upsertedCount);
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo().catch((error) => {
  console.error("Could not seed demo products:", error.name);
  process.exitCode = 1;
});
