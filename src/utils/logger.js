const winston = require('winston');
const mysql = require('mysql2/promise');
const { config } = require('../config');

const LEVEL_PRIORITY = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  verbose: 4,
  debug: 5,
  silly: 6,
};

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: () => new Date().toLocaleString('ru-RU', { timeZone: config.timezone }) }),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'reminder-bot' },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length > 1 ? ` ${JSON.stringify(meta, null, 0)}` : '';
          return `${timestamp} [${level}]: ${message}${metaStr}`;
        })
      ),
    }),
  ],
});

let isSendingAlert = false;
let alertDbPool = null;

function shouldSendTelegramAlert(level) {
  if (!config.telegramAlerts.token) {
    return false;
  }

  if (!config.telegramAlerts.chatId && !config.telegramAlerts.broadcastToAllUsers) {
    return false;
  }

  const messageLevel = LEVEL_PRIORITY[level];
  const thresholdLevel = LEVEL_PRIORITY[config.telegramAlerts.level];

  if (typeof messageLevel !== 'number' || typeof thresholdLevel !== 'number') {
    return false;
  }

  return messageLevel <= thresholdLevel;
}

function truncate(text, maxLength = 3000) {
  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 3)}...`;
}

function serializeMeta(meta) {
  if (!meta || Object.keys(meta).length === 0) {
    return '';
  }

  try {
    return JSON.stringify(meta);
  } catch (_) {
    return '[unserializable meta]';
  }
}

function getAlertDbPool() {
  if (!alertDbPool) {
    alertDbPool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      waitForConnections: true,
      connectionLimit: 2,
      queueLimit: 0,
      charset: 'utf8mb4',
    });
  }

  return alertDbPool;
}

async function fetchRecipientChatIds() {
  if (!config.telegramAlerts.broadcastToAllUsers) {
    return [config.telegramAlerts.chatId].filter(Boolean);
  }

  try {
    const pool = getAlertDbPool();
    const [rows] = await pool.query(
      'SELECT telegram_user_id FROM alert_subscribers ORDER BY updated_at DESC LIMIT ?',
      [config.telegramAlerts.maxRecipients]
    );

    const recipients = rows
      .map((row) => String(row.telegram_user_id || '').trim())
      .filter(Boolean);

    if (config.telegramAlerts.chatId) {
      recipients.push(String(config.telegramAlerts.chatId).trim());
    }

    return [...new Set(recipients)];
  } catch (error) {
    logger.debug('Failed to resolve broadcast recipients', { error: error.message });
    return [config.telegramAlerts.chatId].filter(Boolean);
  }
}

async function sendToChatId(chatId, payloadText, level) {
  const response = await fetch(`https://api.telegram.org/bot${config.telegramAlerts.token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: truncate(payloadText),
      disable_notification: level !== 'error',
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    logger.debug('Telegram alert send failed', { chatId, status: response.status, body });
  }
}

async function sendTelegramAlert(level, message, meta = {}) {
  if (!shouldSendTelegramAlert(level) || isSendingAlert) {
    return;
  }

  isSendingAlert = true;

  try {
    const metaStr = serializeMeta(meta);
    const payloadText =
      `[${level.toUpperCase()}] reminder-bot\n` +
      `${String(message)}\n` +
      `${metaStr ? `meta: ${metaStr}` : ''}`;

    const recipients = await fetchRecipientChatIds();
    for (const chatId of recipients) {
      await sendToChatId(chatId, payloadText, level);
    }
  } catch (error) {
    logger.debug('Telegram alert transport error', { error: error.message });
  } finally {
    isSendingAlert = false;
  }
}

const originalWarn = logger.warn.bind(logger);
logger.warn = (message, meta = {}) => {
  originalWarn(message, meta);
  sendTelegramAlert('warn', message, meta);
};

const originalError = logger.error.bind(logger);
logger.error = (message, meta = {}) => {
  originalError(message, meta);
  sendTelegramAlert('error', message, meta);
};

module.exports = logger;
