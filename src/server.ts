import express from 'express';
import dotenv from 'dotenv';
import authRoutes from './routes/auth';
import webhookRoutes from './routes/webhook';
import actionRoutes from './routes/actions';
import { startLogProcessor } from './workers/logProcessor';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware to parse JSON
app.use(express.json());

// Health check endpoint (GET /health) - < 50ms
app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/webhook', webhookRoutes);
app.use('/api/actions', actionRoutes);

// Start internal workers
startLogProcessor();

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
