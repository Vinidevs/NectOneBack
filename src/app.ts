import express from 'express';
import { userRoutes } from './routes/userRoutes';
import { errorHandler } from './middlewares/errorHandler';

const app = express();

app.use(express.json());

// Rotas
app.use(userRoutes);

// Health check (opcional, mas útil)
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Error handler (SEMPRE por último)
app.use(errorHandler);

export { app };
