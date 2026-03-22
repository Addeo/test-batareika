const { STATES } = require('../models/conversation');
const taskModel = require('../models/task');
const llmService = require('../services/llm.service');
const taskService = require('../services/task.service');
const conversationService = require('../services/conversation.service');
const { formatDeadline, deadlineToUtc, dayjs } = require('../utils/date.utils');
const { config } = require('../config');
const logger = require('../utils/logger');
const { escapeMarkdownV2 } = require('../utils/telegram-markdown-v2');

const processedMessages = new Set();
const MAX_PROCESSED_CACHE = 10000;

function registerMessageHandler(bot) {
  bot.on('message', async (msg) => {
    if (!msg.text || msg.text.startsWith('/')) return;

    const messageId = `${msg.chat.id}_${msg.message_id}`;
    if (processedMessages.has(messageId)) {
      logger.warn('Duplicate message ignored', { messageId });
      return;
    }
    processedMessages.add(messageId);

    if (processedMessages.size > MAX_PROCESSED_CACHE) {
      const entries = [...processedMessages];
      entries.slice(0, MAX_PROCESSED_CACHE / 2).forEach((e) => processedMessages.delete(e));
    }

    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const text = msg.text.trim();

    logger.info('Incoming message', { userId, text: text.substring(0, 200) });

    try {
      const { state, payload } = await conversationService.getUserState(userId);

      switch (state) {
        case STATES.CREATING:
          await handleCreating(bot, chatId, userId, text);
          break;
        case STATES.AWAITING_FIELDS:
          await handleAwaitingFields(bot, chatId, userId, text, payload);
          break;
        case STATES.EDITING:
          await handleEditing(bot, chatId, userId, text, payload);
          break;
        case STATES.EDITING_AWAITING:
          await handleEditingAwaiting(bot, chatId, userId, text, payload);
          break;
        case STATES.IDLE:
        default:
          await handleFreeText(bot, chatId, userId, text);
          break;
      }
    } catch (error) {
      logger.error('Message handling error', { userId, error: error.message, stack: error.stack });
      await bot.sendMessage(chatId,
        '❌ An error occurred while processing your message. Please try again.'
      );
    }
  });
}

async function handleFreeText(bot, chatId, userId, text) {
  await bot.sendMessage(chatId, '🔄 Processing your message...');

  const extracted = await llmService.extractTaskFromText(text);
  const missing = taskService.getMissingFields(extracted);

  if (missing.length === 0) {
    const taskId = await taskService.createDraftTask(userId, extracted);
    await taskService.activateTask(taskId, extracted);
    await conversationService.clearConversation(userId);

    const deadline = formatDeadline(deadlineToUtc(extracted.date, extracted.time));
    await bot.sendMessage(chatId,
      `${escapeMarkdownV2('✅ Reminder created!')}\n\n` +
      `📌 *\\#${taskId}*\n` +
      `*Title:* ${escapeMarkdownV2(extracted.title)}\n` +
      `*Description:* ${escapeMarkdownV2(extracted.description)}\n` +
      `*Deadline:* ${escapeMarkdownV2(deadline)}\n\n` +
      escapeMarkdownV2("I'll remind you 1 minute before the deadline!"),
      { parse_mode: 'MarkdownV2' }
    );
  } else {
    const taskId = await taskService.createDraftTask(userId, extracted);
    await conversationService.startCreation(userId, extracted, taskId);
    const question = buildMissingFieldsQuestion(missing);
    await bot.sendMessage(chatId, question);
  }
}

async function handleCreating(bot, chatId, userId, text) {
  await bot.sendMessage(chatId, '🔄 Processing your message...');

  const extracted = await llmService.extractTaskFromText(text);
  const missing = taskService.getMissingFields(extracted);

  if (missing.length === 0) {
    const taskId = await taskService.createDraftTask(userId, extracted);
    await taskService.activateTask(taskId, extracted);
    await conversationService.clearConversation(userId);

    const deadline = formatDeadline(deadlineToUtc(extracted.date, extracted.time));
    await bot.sendMessage(chatId,
      `${escapeMarkdownV2('✅ Reminder created!')}\n\n` +
      `📌 *\\#${taskId}*\n` +
      `*Title:* ${escapeMarkdownV2(extracted.title)}\n` +
      `*Description:* ${escapeMarkdownV2(extracted.description)}\n` +
      `*Deadline:* ${escapeMarkdownV2(deadline)}\n\n` +
      escapeMarkdownV2("I'll remind you 1 minute before the deadline!"),
      { parse_mode: 'MarkdownV2' }
    );
  } else {
    const taskId = await taskService.createDraftTask(userId, extracted);
    await conversationService.startCreation(userId, extracted, taskId);
    const question = buildMissingFieldsQuestion(missing);
    await bot.sendMessage(chatId, question);
  }
}

async function handleAwaitingFields(bot, chatId, userId, text, payload) {
  const { taskId, extracted: existingExtracted } = payload;
  const missing = taskService.getMissingFields(existingExtracted);

  await bot.sendMessage(chatId, '🔄 Processing...');

  const newExtracted = await llmService.extractMissingFields(text, existingExtracted, missing);
  const merged = taskService.mergeExtracted(existingExtracted, newExtracted);
  const stillMissing = taskService.getMissingFields(merged);

  if (stillMissing.length === 0) {
    await taskService.activateTask(taskId, merged);
    await conversationService.clearConversation(userId);

    const deadline = formatDeadline(deadlineToUtc(merged.date, merged.time));
    await bot.sendMessage(chatId,
      `${escapeMarkdownV2('✅ Reminder created!')}\n\n` +
      `📌 *\\#${taskId}*\n` +
      `*Title:* ${escapeMarkdownV2(merged.title)}\n` +
      `*Description:* ${escapeMarkdownV2(merged.description)}\n` +
      `*Deadline:* ${escapeMarkdownV2(deadline)}\n\n` +
      escapeMarkdownV2("I'll remind you 1 minute before the deadline!"),
      { parse_mode: 'MarkdownV2' }
    );
  } else {
    await conversationService.startCreation(userId, merged, taskId);
    const question = buildMissingFieldsQuestion(stillMissing);
    await bot.sendMessage(chatId, question);
  }
}

async function handleEditing(bot, chatId, userId, text, payload) {
  const { taskId } = payload;

  const task = await taskModel.getTaskByIdAndUser(taskId, userId);
  if (!task) {
    await conversationService.clearConversation(userId);
    await bot.sendMessage(chatId, '❌ Reminder not found.');
    return;
  }

  await bot.sendMessage(chatId, '🔄 Processing your changes...');

  const extracted = await llmService.extractTaskFromText(text);
  const missing = taskService.getMissingFields(extracted);

  if (missing.length === 0) {
    await taskService.updateTaskFields(taskId, extracted);
    await conversationService.clearConversation(userId);

    const deadline = formatDeadline(deadlineToUtc(extracted.date, extracted.time));
    await bot.sendMessage(chatId,
      `${escapeMarkdownV2(`✅ Reminder #${taskId} updated!`)}\n\n` +
      `*Title:* ${escapeMarkdownV2(extracted.title)}\n` +
      `*Description:* ${escapeMarkdownV2(extracted.description)}\n` +
      `*Deadline:* ${escapeMarkdownV2(deadline)}`,
      { parse_mode: 'MarkdownV2' }
    );
  } else {
    const existingExtracted = {
      title: task.title,
      description: task.description,
      date: task.deadline_at ? formatDateFromDb(task.deadline_at) : null,
      time: task.deadline_at ? formatTimeFromDb(task.deadline_at) : null,
    };

    const merged = taskService.mergeExtracted(existingExtracted, extracted);
    const stillMissing = taskService.getMissingFields(merged);

    if (stillMissing.length === 0) {
      await taskService.updateTaskFields(taskId, merged);
      await conversationService.clearConversation(userId);

      const deadline = formatDeadline(deadlineToUtc(merged.date, merged.time));
      await bot.sendMessage(chatId,
        `${escapeMarkdownV2(`✅ Reminder #${taskId} updated!`)}\n\n` +
        `*Title:* ${escapeMarkdownV2(merged.title)}\n` +
        `*Description:* ${escapeMarkdownV2(merged.description)}\n` +
        `*Deadline:* ${escapeMarkdownV2(deadline)}`,
        { parse_mode: 'MarkdownV2' }
      );
    } else {
      await conversationService.startEditingAwait(userId, taskId, merged, stillMissing);
      const question = buildMissingFieldsQuestion(stillMissing);
      await bot.sendMessage(chatId, question);
    }
  }
}

async function handleEditingAwaiting(bot, chatId, userId, text, payload) {
  const { taskId, extracted: existingExtracted, missingFields } = payload;

  await bot.sendMessage(chatId, '🔄 Processing...');

  const newExtracted = await llmService.extractMissingFields(text, existingExtracted, missingFields);
  const merged = taskService.mergeExtracted(existingExtracted, newExtracted);
  const stillMissing = taskService.getMissingFields(merged);

  if (stillMissing.length === 0) {
    await taskService.updateTaskFields(taskId, merged);
    await conversationService.clearConversation(userId);

    const deadline = formatDeadline(deadlineToUtc(merged.date, merged.time));
    await bot.sendMessage(chatId,
      `${escapeMarkdownV2(`✅ Reminder #${taskId} updated!`)}\n\n` +
      `*Title:* ${escapeMarkdownV2(merged.title)}\n` +
      `*Description:* ${escapeMarkdownV2(merged.description)}\n` +
      `*Deadline:* ${escapeMarkdownV2(deadline)}`,
      { parse_mode: 'MarkdownV2' }
    );
  } else {
    await conversationService.startEditingAwait(userId, taskId, merged, stillMissing);
    const question = buildMissingFieldsQuestion(stillMissing);
    await bot.sendMessage(chatId, question);
  }
}

function buildMissingFieldsQuestion(missingFields) {
  const fieldLabels = {
    title: '📌 Task title',
    description: '📝 Task description',
    date: '📅 Date (e.g. 2025-03-25 or "tomorrow")',
    time: '🕐 Time (e.g. 14:00 or "3pm")',
  };

  const questions = missingFields.map((f) => fieldLabels[f] || f);
  return `I still need the following information:\n\n${questions.join('\n')}\n\nPlease provide the missing details, or use /cancel to abort.`;
}

function formatDateFromDb(deadlineAt) {
  return dayjs(deadlineAt).tz(config.timezone).format('YYYY-MM-DD');
}

function formatTimeFromDb(deadlineAt) {
  return dayjs(deadlineAt).tz(config.timezone).format('HH:mm');
}

module.exports = { registerMessageHandler };
