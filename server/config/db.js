import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();
import Order from '../models/Order.js';
import Product from '../models/Product.js';

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      autoIndex: !isProduction,
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
    if (!isProduction) {
      try {
        await Order.syncIndexes();
        await Product.syncIndexes();
      } catch (idxErr) {
        console.warn('Index sync warning:', idxErr.message);
      }
    }
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    // Log error cleanly without exposing sensitive connection string details
    process.exit(1);
  }
};

export default connectDB;
