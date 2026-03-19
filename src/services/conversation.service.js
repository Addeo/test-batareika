const conversationModel = require('../models/conversation');
const { STATES } = require('../models/conversation');

async function startCreation(telegramUserId, extracted, taskId) {
  await conversationModel.setState(telegramUserId, STATES.AWAITING_FIELDS, {
    taskId,
    extracted,
  });
}

async function startEditing(telegramUserId, taskId) {
  await conversationModel.setState(telegramUserId, STATES.EDITING, {
    taskId,
  });
}

async function startEditingAwait(telegramUserId, taskId, extracted, missingFields) {
  await conversationModel.setState(telegramUserId, STATES.EDITING_AWAITING, {
    taskId,
    extracted,
    missingFields,
  });
}

async function updatePayload(telegramUserId, state, payload) {
  await conversationModel.setState(telegramUserId, state, payload);
}

async function getUserState(telegramUserId) {
  return conversationModel.getState(telegramUserId);
}

async function clearConversation(telegramUserId) {
  await conversationModel.clearState(telegramUserId);
}

module.exports = {
  startCreation,
  startEditing,
  startEditingAwait,
  updatePayload,
  getUserState,
  clearConversation,
};
