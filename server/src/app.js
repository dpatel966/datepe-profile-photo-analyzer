import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { analysisRouter, errorHandler } from './analysisRoute.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'blob:'] } },
}));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use('/api', (_request, response, next) => {
  response.set('Cache-Control', 'no-store');
  next();
});
app.get('/api/health', (_request, response) => response.json({
  status: 'ok',
  geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
  model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
}));
app.use('/api', analysisRouter);

app.use(express.static(clientDist));
app.get('*splat', (_request, response) => response.sendFile(path.join(clientDist, 'index.html'), (error) => {
  if (error) response.status(404).send('Frontend build not found. Run npm run build first.');
}));
app.use(errorHandler);

export default app;
