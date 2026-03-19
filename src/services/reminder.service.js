const taskModel = require('../models/task');
const { formatDeadline } = require('../utils/date.utils');
const { config } = require('../config');
const logger = require('../utils/logger');

let intervalId = null;

function formatReminderMessage(task) {
  const deadline = formatDeadline(task.deadline_at);
  return `⏰ *Reminder!*\n\n` +
    `*Title:* ${escapeMarkdown(task.title)}\n` +
    `*Deadline:* ${deadline}\n` +
    `*Description:* ${escapeMarkdown(task.description || 'N/A')}\n\n` +
    `Task #${task.id}`;
}

function escapeMarkdown(text) {
  if (!text) return '';
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&');
}

function startReminderLoop(bot) {
  if (intervalId) {
    clearInterval(intervalId);
  }

  logger.info('Reminder loop started', { intervalMs: config.reminderCheckInterval });

  intervalId = setInterval(async () => {
    try {
      await checkAndSendReminders(bot);
    } catch (error) {
      logger.error('Reminder loop error', { error: error.message });
    }
  }, config.reminderCheckInterval);

  checkAndSendReminders(bot).catch((error) => {
    logger.error('Initial reminder check error', { error: error.message });
  });
}

async function checkAndSendReminders(bot) {
  const pendingTasks = await taskModel.getTasksPendingNotification();
  const overdueTasks = await taskModel.getOverdueUnnotifiedTasks();

  const allTasks = [...pendingTasks, ...overdueTasks];
  const seen = new Set();

  for (const task of allTasks) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);

    try {
      const message = formatReminderMessage(task);
      await bot.sendMessage(task.telegram_user_id, message, { parse_mode: 'MarkdownV2' });
      await taskModel.markNotified(task.id);
      logger.info('Reminder sent', { taskId: task.id, userId: task.telegram_user_id });
    } catch (error) {
      logger.error('Failed to send reminder', {
        taskId: task.id,
        userId: task.telegram_user_id,
        error: error.message,
      });
    }
  }
}

function stopReminderLoop() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    logger.info('Reminder loop stopped');
  }
}

module.exports = {
  startReminderLoop,
  stopReminderLoop,
  formatReminderMessage,
};
