const taskModel = require('../models/task');
const taskService = require('../services/task.service');
const conversationService = require('../services/conversation.service');
const { STATES } = require('../models/conversation');
const { formatDeadline } = require('../utils/date.utils');
const logger = require('../utils/logger');
const { escapeMarkdownV2 } = require('../utils/telegram-markdown-v2');

function registerCommandHandlers(bot) {
  bot.onText(/\/start/, handleStart(bot));
  bot.onText(/\/new/, handleNew(bot));
  bot.onText(/\/tasks/, handleTasks(bot));
  bot.onText(/\/task\s+(\d+)/, handleTaskDetail(bot));
  bot.onText(/\/edit\s+(\d+)/, handleEdit(bot));
  bot.onText(/\/delete\s+(\d+)/, handleDelete(bot));
  bot.onText(/\/cancel/, handleCancel(bot));
  bot.onText(/\/help/, handleHelp(bot));
}

function handleStart(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    await bot.sendMessage(chatId,
      '👋 Welcome to the Reminder Bot!\n\n' +
      'I can help you create reminders from natural language.\n' +
      'Just send me a message like:\n' +
      '"Remind me to call John tomorrow at 3pm"\n\n' +
      'Or use /new to start creating a reminder.\n' +
      'Type /help to see all commands.'
    );
  };
}

function handleHelp(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    await bot.sendMessage(chatId,
      '📋 *Available commands:*\n\n' +
      '/new — Create a new reminder\n' +
      '/tasks — List active reminders\n' +
      '/task <id> — View reminder details\n' +
      '/edit <id> — Edit a reminder\n' +
      '/delete <id> — Delete a reminder\n' +
      '/cancel — Cancel current action\n' +
      '/help — Show this help message\n\n' +
      "You can also just send me text and I'll create a reminder from it\\!",
      { parse_mode: 'MarkdownV2' }
    );
  };
}

function handleNew(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    await conversationService.clearConversation(userId);
    await conversationService.updatePayload(userId, STATES.CREATING, {});
    await bot.sendMessage(chatId,
      '📝 Please describe your reminder. For example:\n' +
      '"Meeting with the team on March 25 at 14:00"'
    );
    logger.info('New task creation started', { userId });
  };
}

function handleTasks(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    try {
      const tasks = await taskModel.getActiveTasksByUser(userId);

      if (tasks.length === 0) {
        await bot.sendMessage(chatId, '📭 You have no active reminders.');
        return;
      }

      let message = '📋 *Your active reminders:*\n\n';
      for (const task of tasks) {
        const deadline = formatDeadline(task.deadline_at);
        message += `*\\#${task.id}* — ${escapeMarkdownV2(task.title)}\n` +
          `  📅 ${escapeMarkdownV2(deadline)}\n\n`;
      }

      await bot.sendMessage(chatId, message, { parse_mode: 'MarkdownV2' });
    } catch (error) {
      logger.error('Error listing tasks', { userId, error: error.message });
      await bot.sendMessage(chatId, '❌ Error loading reminders. Please try again.');
    }
  };
}

function handleTaskDetail(bot) {
  return async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const taskId = parseInt(match[1], 10);

    try {
      const task = await taskModel.getTaskByIdAndUser(taskId, userId);

      if (!task || task.status === taskModel.STATUSES.DELETED) {
        await bot.sendMessage(chatId, '❌ Reminder not found.');
        return;
      }

      const deadline = task.deadline_at ? formatDeadline(task.deadline_at) : 'Not set';
      const message =
        `📌 *${escapeMarkdownV2(`Reminder #${task.id}`)}*\n\n` +
        `*Title:* ${escapeMarkdownV2(task.title || 'N/A')}\n` +
        `*Description:* ${escapeMarkdownV2(task.description || 'N/A')}\n` +
        `*Deadline:* ${escapeMarkdownV2(deadline)}\n` +
        `*Status:* ${escapeMarkdownV2(task.status)}\n` +
        `*Notified:* ${task.notified ? 'Yes' : 'No'}`;

      await bot.sendMessage(chatId, message, { parse_mode: 'MarkdownV2' });
    } catch (error) {
      logger.error('Error viewing task', { userId, taskId, error: error.message });
      await bot.sendMessage(chatId, '❌ Error loading reminder details.');
    }
  };
}

function handleEdit(bot) {
  return async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const taskId = parseInt(match[1], 10);

    try {
      const task = await taskModel.getTaskByIdAndUser(taskId, userId);

      if (!task || task.status === taskModel.STATUSES.DELETED) {
        await bot.sendMessage(chatId, '❌ Reminder not found.');
        return;
      }

      if (task.status !== taskModel.STATUSES.ACTIVE) {
        await bot.sendMessage(chatId, '❌ Only active reminders can be edited.');
        return;
      }

      await conversationService.startEditing(userId, taskId);
      await bot.sendMessage(chatId,
        `✏️ *${escapeMarkdownV2(`Editing reminder #${taskId}:`)}*\n` +
        `*Title:* ${escapeMarkdownV2(task.title)}\n\n` +
        "Send me the updated information\\. I'll process it through LLM\\.\n" +
        'Use /cancel to abort editing\\.',
        { parse_mode: 'MarkdownV2' }
      );
      logger.info('Task editing started', { userId, taskId });
    } catch (error) {
      logger.error('Error starting edit', { userId, taskId, error: error.message });
      await bot.sendMessage(chatId, '❌ Error starting edit. Please try again.');
    }
  };
}

function handleDelete(bot) {
  return async (msg, match) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const taskId = parseInt(match[1], 10);

    try {
      const task = await taskModel.getTaskByIdAndUser(taskId, userId);

      if (!task || task.status === taskModel.STATUSES.DELETED) {
        await bot.sendMessage(chatId, '❌ Reminder not found.');
        return;
      }

      await taskService.deleteTask(taskId);
      await bot.sendMessage(chatId, `🗑️ Reminder #${taskId} has been deleted.`);
    } catch (error) {
      logger.error('Error deleting task', { userId, taskId, error: error.message });
      await bot.sendMessage(chatId, '❌ Error deleting reminder. Please try again.');
    }
  };
}

function handleCancel(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    const { state, payload } = await conversationService.getUserState(userId);

    if (state === STATES.IDLE) {
      await bot.sendMessage(chatId, 'ℹ️ Nothing to cancel.');
      return;
    }

    if (payload?.taskId && (state === STATES.AWAITING_FIELDS || state === STATES.CREATING)) {
      await taskService.cancelDraft(payload.taskId);
    }

    await conversationService.clearConversation(userId);
    await bot.sendMessage(chatId, '❌ Current action has been cancelled.');
    logger.info('Action cancelled', { userId, previousState: state });
  };
}

module.exports = { registerCommandHandlers };
