const taskModel = require('../models/task');
const { deadlineToUtc } = require('../utils/date.utils');
const logger = require('../utils/logger');

const REQUIRED_FIELDS = ['title', 'date', 'time', 'description'];

function getMissingFields(extracted) {
  return REQUIRED_FIELDS.filter((field) => !extracted[field]);
}

function mergeExtracted(existing, newData) {
  const merged = { ...existing };
  for (const field of REQUIRED_FIELDS) {
    if (newData[field] && !merged[field]) {
      merged[field] = newData[field];
    }
  }
  return merged;
}

async function createDraftTask(telegramUserId, extracted) {
  const deadlineAt = (extracted.date && extracted.time)
    ? deadlineToUtc(extracted.date, extracted.time)
    : null;

  const taskId = await taskModel.createTask(telegramUserId, {
    title: extracted.title,
    description: extracted.description,
    deadlineAt,
    status: taskModel.STATUSES.DRAFT,
  });

  return taskId;
}

async function activateTask(taskId, extracted) {
  const deadlineAt = deadlineToUtc(extracted.date, extracted.time);
  if (!deadlineAt) {
    throw new Error('Invalid date/time combination');
  }

  await taskModel.updateTask(taskId, {
    title: extracted.title,
    description: extracted.description,
    deadline_at: deadlineAt,
    status: taskModel.STATUSES.ACTIVE,
    notified: 0,
  });

  logger.info('Task activated', { taskId });
}

async function updateTaskFields(taskId, extracted) {
  const updates = {};

  if (extracted.title) updates.title = extracted.title;
  if (extracted.description) updates.description = extracted.description;

  if (extracted.date && extracted.time) {
    const deadlineAt = deadlineToUtc(extracted.date, extracted.time);
    if (deadlineAt) {
      updates.deadline_at = deadlineAt;
      updates.notified = 0;
    }
  }

  if (Object.keys(updates).length > 0) {
    await taskModel.updateTask(taskId, updates);
  }
}

async function deleteTask(taskId) {
  await taskModel.softDeleteTask(taskId);
  logger.info('Task deleted', { taskId });
}

async function cancelDraft(taskId) {
  await taskModel.updateTask(taskId, { status: taskModel.STATUSES.CANCELED });
  logger.info('Draft task canceled', { taskId });
}

module.exports = {
  REQUIRED_FIELDS,
  getMissingFields,
  mergeExtracted,
  createDraftTask,
  activateTask,
  updateTaskFields,
  deleteTask,
  cancelDraft,
};
