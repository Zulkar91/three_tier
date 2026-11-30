const mongoose = require('mongoose');
const { createApp } = require('./app');
const Item = require('./item');

const {
  PORT = 5000,
  MONGO_URI,                       // <-- NAYA: full connection string
  MONGO_HOST = 'localhost',
  MONGO_PORT = '27017',
  MONGO_DATABASE = 'todo',
  MONGO_USERNAME,
  MONGO_PASSWORD,
  MONGO_AUTH_SOURCE = 'admin',
} = process.env;

// Agar MONGO_URI diya hai to wahi use karo, warna purane vars se build karo
const uri =
  MONGO_URI ||
  `mongodb://${MONGO_HOST}:${MONGO_PORT}/${MONGO_DATABASE}`;

const options = {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000,
};

if (MONGO_USERNAME) {
  if (!MONGO_PASSWORD) {
    throw new Error('MONGO_PASSWORD is required when MONGO_USERNAME is set');
  }
  Object.assign(options, {
    user: MONGO_USERNAME,
    pass: MONGO_PASSWORD,
    authSource: MONGO_AUTH_SOURCE,
  });
}

const log = (level, message) =>
  console.log(JSON.stringify({ level, message }));

// Jahan Mongo connect ho raha hai wahan log karo, lekin password hide karo
function safeUri(u) {
  try {
    const parsed = new URL(u);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return '<invalid-uri>';
  }
}

async function connectWithRetry() {
  try {
    log('info', `Connecting to MongoDB at ${safeUri(uri)}`);
    await mongoose.connect(uri, options);
    log('info', 'MongoDB connected');
  } catch (err) {
    log('error', `MongoDB connection failed: ${err.message}. 5 sec mein retry`);
    setTimeout(connectWithRetry, 5000);
  }
}

mongoose.set('bufferCommands', false);

const app = createApp({
  Item,
  isDbReady: () => mongoose.connection.readyState === 1,
});

// 0.0.0.0 pe bind karna zaroori hai, warna Pod ke andar hi rahega
const server = app.listen(PORT, '0.0.0.0', () =>
  log('info', `Backend port ${PORT} par chal raha hai`)
);

connectWithRetry();

function shutdown(signal) {
  log('info', `${signal} mila, shutdown ho raha hai`);
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
