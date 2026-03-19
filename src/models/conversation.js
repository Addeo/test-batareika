const { query } = require('../db');
const logger = require('../utils/logger');

const STATES = {
  IDLE: 'IDLE',
  CREATING: 'CREATING',
  AWAITING_FIELDS: 'AWAITING_FIELDS',
  EDITING: 'EDITING',
  EDITING_AWAITING: 'EDITING_AWAITING',
};

async function getState(telegramUserId) {
  const rows = await query(
    'SELECT * FROM conversation_states WHERE telegram_user_id = ?',
    [telegramUserId]
  );
  if (rows.length === 0) return { state: STATES.IDLE, payload: null };

  const row = rows[0];
  return {
    state: row.state,
    payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
  };
}

async function setState(telegramUserId, state, payload = null) {
  const payloadJson = payload ? JSON.stringify(payload) : null;
  await query(
    `INSERT INTO conversation_states (telegram_user_id, state, payload)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE state = VALUES(state), payload = VALUES(payload)`,
    [telegramUserId, state, payloadJson]
  );
  logger.info('Conversation state updated', { telegramUserId, state });
}

async function clearState(telegramUserId) {
  await setState(telegramUserId, STATES.IDLE, null);
}

module.exports = {
  STATES,
  getState,
  setState,
  clearState,
};
