import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { Server } from 'socket.io';
import { connectDB } from './config/db.js';
import authRoutes from './routes/auth.js';
import incidentRoutes from './routes/incidents.js';
import userRoutes from './routes/users.js';
import notificationRoutes from './routes/notifications.js';
import { initQueue } from './services/queue.js';
import jwt from 'jsonwebtoken';
import User from './models/User.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set and contain at least 32 characters.');
}

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',').map(origin => origin.trim()).filter(Boolean);
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true
};

app.set('trust proxy', 1);
app.set('io', null);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 500, standardHeaders: true, legacyHeaders: false }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'IssuePilot API' }));
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/notifications', notificationRoutes);
app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 11000) return res.status(409).json({ message: 'A record with this value already exists.' });
  if (err.message === 'Origin is not allowed by CORS') return res.status(403).json({ message: err.message });
  return res.status(500).json({ message: process.env.NODE_ENV === 'production' ? 'Server error' : err.message });
});

const io = new Server(server, { cors: corsOptions });
app.set('io', io);
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.id).select('_id');
    if (!user) return next(new Error('User not found'));
    socket.userId = user._id.toString();
    next();
  } catch {
    next(new Error('Invalid socket token'));
  }
});
io.on('connection', socket => {
  socket.join(`user:${socket.userId}`);
  socket.on('incident:join', id => {
    if (typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) socket.join(`incident:${id}`);
  });
  socket.on('incident:leave', id => {
    if (typeof id === 'string') socket.leave(`incident:${id}`);
  });
});

const port = process.env.PORT || 5000;
connectDB().then(() => {
  initQueue(io);
  server.listen(port, '0.0.0.0', () => console.log(`IssuePilot API listening on port ${port}`));
}).catch(err => {
  console.error('Database connection failed:', err.message);
  process.exit(1);
});
