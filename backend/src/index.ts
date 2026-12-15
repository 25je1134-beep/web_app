import 'dotenv/config';
import { validateEnv } from './config/env';

// 1. Validate all required environment variables before anything else
validateEnv();

import express from 'express';
import cors from 'cors';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import { connectMongoDB } from './config/database';
import { redisClient } from './config/redis';

const app = express();

// 2. CORS — allow requests only from the configured Dashboard origin
app.use(
  cors({
    origin: process.env.DASHBOARD_ORIGIN || 'http://localhost:3000',
    credentials: true,
  })
);

// 3. Session middleware with MongoDB store
app.use(
  session({
    secret: process.env.SESSION_SECRET!,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI! }),
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    },
  })
);

// 4. JSON body parser
app.use(express.json());

// 5. Connect to MongoDB
connectMongoDB();

// 6. Redis client is imported above; importing triggers the connection
void redisClient; // keep the reference so the module isn't tree-shaken

// Health-check route
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'DevGuard AI Backend' });
});

// 7. Start server
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`[DevGuard AI] Backend running on port ${PORT}`);
});

export default app;
