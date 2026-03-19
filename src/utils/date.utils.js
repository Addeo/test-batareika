const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const customParseFormat = require('dayjs/plugin/customParseFormat');
const { config } = require('../config');

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

function nowInTimezone() {
  return dayjs().tz(config.timezone);
}

function parseDeadline(date, time) {
  const combined = `${date} ${time}`;
  const parsed = dayjs.tz(combined, 'YYYY-MM-DD HH:mm', config.timezone);
  if (!parsed.isValid()) {
    return null;
  }
  return parsed;
}

function formatDeadline(deadlineAt) {
  return dayjs(deadlineAt).tz(config.timezone).format('DD.MM.YYYY HH:mm');
}

function deadlineToUtc(date, time) {
  const parsed = parseDeadline(date, time);
  if (!parsed) return null;
  return parsed.utc().format('YYYY-MM-DD HH:mm:ss');
}

function isWithinOneMinute(deadlineAt) {
  const now = dayjs().utc();
  const deadline = dayjs(deadlineAt).utc();
  const diff = deadline.diff(now, 'second');
  return diff >= 0 && diff <= 60;
}

function isPast(deadlineAt) {
  const now = dayjs().utc();
  const deadline = dayjs(deadlineAt).utc();
  return deadline.isBefore(now);
}

module.exports = {
  nowInTimezone,
  parseDeadline,
  formatDeadline,
  deadlineToUtc,
  isWithinOneMinute,
  isPast,
  dayjs,
};
