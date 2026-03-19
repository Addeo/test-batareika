const { query } = require('../db');
const logger = require('../utils/logger');

const STATUSES = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  DONE: 'DONE',
  CANCELED: 'CANCELED',
  DELETED: 'DELETED',
};

async function createTask(telegramUserId, { title, description, deadlineAt, status }) {
  const result = await query(
    `INSERT INTO tasks (telegram_user_id, status, title, description, deadline_at)
     VALUES (?, ?, ?, ?, ?)`,
    [telegramUserId, status || STATUSES.DRAFT, title || null, description || null, deadlineAt || null]
  );
  logger.info('Task created', { taskId: result.insertId, telegramUserId });
  return result.insertId;
}

async function updateTask(taskId, fields) {
  const allowedFields = ['status', 'title', 'description', 'deadline_at', 'notified'];
  const setClauses = [];
  const values = [];

  for (const [key, value] of Object.entries(fields)) {
    if (allowedFields.includes(key)) {
      setClauses.push(`${key} = ?`);
      values.push(value);
    }
  }

  if (setClauses.length === 0) return;

  values.push(taskId);
  await query(`UPDATE tasks SET ${setClauses.join(', ')} WHERE id = ?`, values);
  logger.info('Task updated', { taskId, fields: Object.keys(fields) });
}

async function getTaskById(taskId) {
  const rows = await query('SELECT * FROM tasks WHERE id = ?', [taskId]);
  return rows[0] || null;
}

async function getTaskByIdAndUser(taskId, telegramUserId) {
  const rows = await query(
    'SELECT * FROM tasks WHERE id = ? AND telegram_user_id = ?',
    [taskId, telegramUserId]
  );
  return rows[0] || null;
}

async function getActiveTasksByUser(telegramUserId) {
  return query(
    'SELECT * FROM tasks WHERE telegram_user_id = ? AND status = ? ORDER BY deadline_at ASC',
    [telegramUserId, STATUSES.ACTIVE]
  );
}

async function getTasksPendingNotification() {
  return query(
    `SELECT * FROM tasks
     WHERE status = ? AND notified = 0 AND deadline_at IS NOT NULL
       AND deadline_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)
       AND deadline_at >= UTC_TIMESTAMP()`,
    [STATUSES.ACTIVE]
  );
}

async function getOverdueUnnotifiedTasks() {
  return query(
    `SELECT * FROM tasks
     WHERE status = ? AND notified = 0 AND deadline_at IS NOT NULL
       AND deadline_at < UTC_TIMESTAMP()`,
    [STATUSES.ACTIVE]
  );
}

async function markNotified(taskId) {
  await query('UPDATE tasks SET notified = 1 WHERE id = ?', [taskId]);
}

async function softDeleteTask(taskId) {
  await updateTask(taskId, { status: STATUSES.DELETED });
}

module.exports = {
  STATUSES,
  createTask,
  updateTask,
  getTaskById,
  getTaskByIdAndUser,
  getActiveTasksByUser,
  getTasksPendingNotification,
  getOverdueUnnotifiedTasks,
  markNotified,
  softDeleteTask,
};
