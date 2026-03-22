/**
 * Escapes user-controlled and plain text for Telegram MarkdownV2 (parse_mode).
 * @see https://core.telegram.org/bots/api#markdownv2-style
 */
function escapeMarkdownV2(text) {
  if (text == null || text === '') return '';
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&');
}

module.exports = { escapeMarkdownV2 };
