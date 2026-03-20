const TelegramBot = require('node-telegram-bot-api');
const { config, validateConfig } = require('./config');
const logger = require('./utils/logger');
const { getPool, closePool } = require('./db');
const { registerCommandHandlers } = require('./handlers/command.handler');
const { registerMessageHandler } = require('./handlers/message.handler');
const { registerAlertBotHandlers } = require('./handlers/alert-bot.handler');
const { startReminderLoop, stopReminderLoop } = require('./services/reminder.service');

async function runMigrations() {
  const fs = require('fs');
  const path = require('path');

  const pool = getPool();
  const sqlPath = path.join(__dirname, 'migrations', 'init.sql');
  const sql = fs.readFileSync(sqlPath, 'utf-8');

  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    await pool.query(statement);
  }
  logger.info('Database migrations applied');
}

async function main() {
  try {
    validateConfig();
    logger.info('Configuration validated');

    await runMigrations();
    logger.info('Database ready');

    const bot = new TelegramBot(config.telegram.token, { polling: true });

    bot.on('polling_error', (error) => {
      logger.error('Telegram polling error', { error: error.message });
    });

    registerCommandHandlers(bot);
    registerMessageHandler(bot);
    logger.info('Bot handlers registered');

    let alertBot = null;
    if (config.telegramAlerts.token) {
      alertBot = new TelegramBot(config.telegramAlerts.token, { polling: true });
      alertBot.on('polling_error', (error) => {
        logger.error('Telegram alert bot polling error', { error: error.message });
      });
      registerAlertBotHandlers(alertBot);
      logger.info('Alert bot handlers registered');
    } else {
      logger.info('Alert bot disabled (TELEGRAM_ALERT_BOT_TOKEN not set)');
    }

    startReminderLoop(bot);
    logger.info('Reminder bot is running');

    const shutdown = async (signal) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      stopReminderLoop();
      bot.stopPolling();
      if (alertBot) {
        alertBot.stopPolling();
      }
      await closePool();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    logger.error('Fatal startup error', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

main();
