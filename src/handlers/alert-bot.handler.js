const alertSubscriberModel = require('../models/alert-subscriber');
const logger = require('../utils/logger');

function registerAlertBotHandlers(alertBot) {
  alertBot.onText(/\/start/, handleStart(alertBot));
  alertBot.onText(/\/subscribe/, handleSubscribe(alertBot));
  alertBot.onText(/\/unsubscribe/, handleUnsubscribe(alertBot));
  alertBot.onText(/\/help/, handleHelp(alertBot));
}

function requirePrivateChat(msg, send) {
  if (msg.chat.type !== 'private') {
    send('Please write to me in a private chat (DM) only.');
    return false;
  }
  return true;
}

function handleStart(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    if (!requirePrivateChat(msg, (t) => bot.sendMessage(chatId, t))) return;

    const userId = msg.from.id;
    try {
      await alertSubscriberModel.subscribe(userId);
      await bot.sendMessage(
        chatId,
        '✅ Subscribed to system alerts (warn / error).\n\n' +
          'You will receive messages from this bot when the reminder service logs warnings or errors.\n\n' +
          'Commands:\n' +
          '/subscribe — subscribe again\n' +
          '/unsubscribe — stop alerts\n' +
          '/help — help'
      );
    } catch (error) {
      logger.error('Alert bot /start failed', { userId, error: error.message });
      await bot.sendMessage(chatId, '❌ Could not save subscription. Try again later.');
    }
  };
}

function handleSubscribe(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    if (!requirePrivateChat(msg, (t) => bot.sendMessage(chatId, t))) return;

    const userId = msg.from.id;
    try {
      await alertSubscriberModel.subscribe(userId);
      await bot.sendMessage(chatId, '✅ You are subscribed to system alerts.');
    } catch (error) {
      logger.error('Alert bot /subscribe failed', { userId, error: error.message });
      await bot.sendMessage(chatId, '❌ Could not subscribe. Try again later.');
    }
  };
}

function handleUnsubscribe(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    if (!requirePrivateChat(msg, (t) => bot.sendMessage(chatId, t))) return;

    const userId = msg.from.id;
    try {
      await alertSubscriberModel.unsubscribe(userId);
      await bot.sendMessage(chatId, '✅ You will no longer receive system alerts.');
    } catch (error) {
      logger.error('Alert bot /unsubscribe failed', { userId, error: error.message });
      await bot.sendMessage(chatId, '❌ Could not unsubscribe. Try again later.');
    }
  };
}

function handleHelp(bot) {
  return async (msg) => {
    const chatId = msg.chat.id;
    await bot.sendMessage(
      chatId,
      '📋 *Alert bot*\n\n' +
        'This bot sends operational warnings and errors from the reminder service.\n\n' +
        '*Commands:*\n' +
        '/start — subscribe to alerts\n' +
        '/subscribe — subscribe\n' +
        '/unsubscribe — unsubscribe\n' +
        '/help — this message',
      { parse_mode: 'Markdown' }
    );
  };
}

module.exports = { registerAlertBotHandlers };
