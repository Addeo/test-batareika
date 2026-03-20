require('dotenv').config();

const config = {
  telegram: {
    token: process.env.TELEGRAM_BOT_TOKEN,
  },
  telegramAlerts: {
    token: process.env.TELEGRAM_ALERT_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_ALERT_CHAT_ID || '',
    broadcastToAllUsers: process.env.TELEGRAM_ALERT_BROADCAST_ALL_USERS === 'true',
    maxRecipients: parseInt(process.env.TELEGRAM_ALERT_MAX_RECIPIENTS, 10) || 500,
    level: process.env.TELEGRAM_ALERT_LEVEL || 'warn',
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'reminder_bot',
  },
  llm: {
    apiKey: process.env.LLM_API_KEY,
    model: process.env.LLM_MODEL || 'gpt-4o-mini',
    baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
    maxRetries: parseInt(process.env.LLM_MAX_RETRIES, 10) || 3,
  },
  timezone: process.env.TZ_DEFAULT || 'Europe/Moscow',
  reminderCheckInterval: parseInt(process.env.REMINDER_CHECK_INTERVAL_MS, 10) || 15000,
};

function validateConfig() {
  const required = [
    ['TELEGRAM_BOT_TOKEN', config.telegram.token],
    ['LLM_API_KEY', config.llm.apiKey],
  ];

  const missing = required.filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { config, validateConfig };
