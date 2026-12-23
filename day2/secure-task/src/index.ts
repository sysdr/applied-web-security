import { app } from './app.js';
import { demo } from './demo.js';

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Dashboard: http://localhost:${PORT}/dashboard/`);
  demo.configure(PORT);
  if (process.env.DEMO === '1') {
    demo.start();
    console.log('Demo traffic generator: enabled');
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use` : err);
  process.exit(1);
});

function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  demo.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
