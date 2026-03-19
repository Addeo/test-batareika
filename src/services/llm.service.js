const OpenAI = require('openai');
const { config } = require('../config');
const logger = require('../utils/logger');
const { nowInTimezone } = require('../utils/date.utils');

const client = new OpenAI({
  apiKey: config.llm.apiKey,
  baseURL: config.llm.baseUrl,
});

const SYSTEM_PROMPT = `You are a task extraction assistant. Your job is to parse user messages and extract reminder/task details.

You MUST respond with valid JSON only. No additional text, no markdown formatting.

The JSON schema:
{
  "title": "<string or null> short task title",
  "description": "<string or null> task description",
  "date": "<string or null> in YYYY-MM-DD format",
  "time": "<string or null> in HH:mm format (24h)"
}

Rules:
- Extract as many fields as possible from the user's message.
- If a field cannot be determined, set it to null.
- For relative dates like "tomorrow", "next Monday", calculate relative to the current date/time provided.
- For relative times like "in 2 hours", calculate relative to the current time provided.
- Always use 24-hour time format.
- The title should be concise (max 100 chars).
- The description should capture any additional details.
- If only a title can be extracted, set other fields to null.
- Respond ONLY with JSON, nothing else.`;

function buildUserPrompt(userMessage) {
  const now = nowInTimezone();
  return `Current date and time: ${now.format('YYYY-MM-DD HH:mm')} (${config.timezone})
Current day of week: ${now.format('dddd')}

User message: "${userMessage}"`;
}

async function extractTaskFromText(userMessage) {
  const userPrompt = buildUserPrompt(userMessage);
  let lastError = null;

  for (let attempt = 1; attempt <= config.llm.maxRetries; attempt++) {
    try {
      logger.info('LLM request', { attempt, userMessage: userMessage.substring(0, 200) });

      const response = await client.chat.completions.create({
        model: config.llm.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.1,
        max_tokens: 500,
      });

      const raw = response.choices[0].message.content.trim();
      logger.info('LLM response', { raw: raw.substring(0, 500) });

      const parsed = parseAndValidate(raw);
      return parsed;
    } catch (error) {
      lastError = error;
      logger.warn('LLM request failed', { attempt, error: error.message });

      if (attempt < config.llm.maxRetries) {
        await sleep(1000 * attempt);
      }
    }
  }

  logger.error('LLM exhausted all retries', { error: lastError?.message });
  throw new Error('Failed to process text with LLM after multiple attempts');
}

async function extractMissingFields(userMessage, existingFields, missingFields) {
  const now = nowInTimezone();
  const prompt = `Current date and time: ${now.format('YYYY-MM-DD HH:mm')} (${config.timezone})
Current day of week: ${now.format('dddd')}

The user is providing additional information for a task being created.
Existing task fields: ${JSON.stringify(existingFields)}
Missing fields that need to be extracted: ${JSON.stringify(missingFields)}

User message: "${userMessage}"

Extract the missing field values from the user's message.
Respond with JSON containing ONLY the fields you can extract. Use the same schema:
{
  "title": "<string or null>",
  "description": "<string or null>",
  "date": "<string or null> YYYY-MM-DD",
  "time": "<string or null> HH:mm"
}

Set fields to null if still not determinable.`;

  let lastError = null;

  for (let attempt = 1; attempt <= config.llm.maxRetries; attempt++) {
    try {
      logger.info('LLM missing fields request', { attempt, missingFields });

      const response = await client.chat.completions.create({
        model: config.llm.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: prompt },
        ],
        temperature: 0.1,
        max_tokens: 500,
      });

      const raw = response.choices[0].message.content.trim();
      logger.info('LLM missing fields response', { raw: raw.substring(0, 500) });

      return parseAndValidate(raw);
    } catch (error) {
      lastError = error;
      logger.warn('LLM missing fields request failed', { attempt, error: error.message });

      if (attempt < config.llm.maxRetries) {
        await sleep(1000 * attempt);
      }
    }
  }

  logger.error('LLM exhausted all retries for missing fields', { error: lastError?.message });
  throw new Error('Failed to extract missing fields after multiple attempts');
}

function parseAndValidate(raw) {
  let cleaned = raw;
  const jsonMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    cleaned = jsonMatch[1].trim();
  }

  const parsed = JSON.parse(cleaned);

  return {
    title: typeof parsed.title === 'string' ? parsed.title.substring(0, 255) : null,
    description: typeof parsed.description === 'string' ? parsed.description : null,
    date: isValidDate(parsed.date) ? parsed.date : null,
    time: isValidTime(parsed.time) ? parsed.time : null,
  };
}

function isValidDate(str) {
  if (typeof str !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function isValidTime(str) {
  if (typeof str !== 'string') return false;
  return /^\d{2}:\d{2}$/.test(str);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
  extractTaskFromText,
  extractMissingFields,
};
