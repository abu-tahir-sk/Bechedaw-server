import mongoose from "mongoose";
import { env } from "../config/env";

let connected = false;

export async function connectDB(): Promise<void> {
  if (connected) return;
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.MONGODB_URI, { autoIndex: true });
  connected = true;
  console.log(`🗄️  MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDB(): Promise<void> {
  if (!connected) return;
  await mongoose.connection.close();
  connected = false;
}
