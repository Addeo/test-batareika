const { query } = require('../db');
const logger = require('../utils/logger');

async function subscribe(telegramUserId) {
  await query(
    `INSERT INTO alert_subscribers (telegram_user_id)
     VALUES (?)
     ON DUPLICATE KEY UPDATE updated_at = CURRENT_TIMESTAMP`,
    [telegramUserId]
  );
  logger.info('Alert subscriber added', { telegramUserId });
}

async function unsubscribe(telegramUserId) {
  await query('DELETE FROM alert_subscribers WHERE telegram_user_id = ?', [telegramUserId]);
  logger.info('Alert subscriber removed', { telegramUserId });
}

async function isSubscribed(telegramUserId) {
  const rows = await query(
    'SELECT 1 FROM alert_subscribers WHERE telegram_user_id = ? LIMIT 1',
    [telegramUserId]
  );
  return rows.length > 0;
}

module.exports = {
  subscribe,
  unsubscribe,
  isSubscribed,
};
