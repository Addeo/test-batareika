# Telegram Reminder Bot

A Telegram bot that creates reminders from natural language using LLM-based text extraction.

## Features

- **Natural language processing**: Send any text and the bot extracts task structure (title, description, date, time) using LLM
- **Smart follow-up**: If information is missing, the bot asks follow-up questions
- **Deadline reminders**: Sends notifications 1 minute before each deadline
- **Task management**: Create, view, edit, and delete reminders
- **Restart-safe**: All tasks persist in MySQL; reminders resume after restart
- **Idempotent**: Duplicate messages are ignored

## Architecture

```
src/
├── index.js                 # Entry point, startup logic
├── config.js                # Environment-based configuration
├── db.js                    # MySQL connection pool
├── models/
│   ├── task.js              # Task data access (CRUD)
│   └── conversation.js      # Conversation state persistence
├── services/
│   ├── llm.service.js       # LLM API integration (OpenAI-compatible)
│   ├── task.service.js      # Task business logic
│   ├── conversation.service.js  # State management
│   └── reminder.service.js  # Reminder scheduler
├── handlers/
│   ├── command.handler.js   # Bot command handlers (/new, /tasks, etc.)
│   └── message.handler.js   # Free text + conversation flow
├── utils/
│   ├── logger.js            # Winston logger
│   └── date.utils.js        # Date/time utilities (dayjs)
└── migrations/
    ├── init.sql             # Database schema
    └── run.js               # Standalone migration runner
```

## LLM Usage

### Model

Default: `gpt-4o-mini` (configurable via `LLM_MODEL` env var). Any OpenAI-compatible API can be used by changing `LLM_BASE_URL`.

### Request Format

The bot sends a system prompt instructing the LLM to act as a task extraction assistant, followed by the user's message with current date/time context.

### Response Format

The LLM returns a strict JSON object:

```json
{
  "title": "Meeting with team",
  "description": "Discuss Q2 planning",
  "date": "2025-03-25",
  "time": "14:00"
}
```

Fields are set to `null` if not determinable from the text. The application validates the response format and retries up to 3 times on failure.

## Bot Commands

| Command | Description |
|---------|-------------|
| `/start` | Welcome message |
| `/new` | Create a new reminder |
| `/tasks` | List active reminders |
| `/task <id>` | View reminder details |
| `/edit <id>` | Edit a reminder |
| `/delete <id>` | Delete a reminder |
| `/cancel` | Cancel current action |
| `/help` | Show help |

## Data Model

### Task

| Field | Type | Description |
|-------|------|-------------|
| `id` | INT (PK) | Auto-increment |
| `telegram_user_id` | BIGINT | Telegram user ID |
| `status` | ENUM | DRAFT, ACTIVE, DONE, CANCELED, DELETED |
| `title` | VARCHAR(255) | Task title |
| `description` | TEXT | Task description |
| `deadline_at` | DATETIME | Deadline in UTC |
| `notified` | TINYINT | Whether reminder was sent |
| `created_at` | DATETIME | Creation timestamp |
| `updated_at` | DATETIME | Last update timestamp |

### ConversationState

| Field | Type | Description |
|-------|------|-------------|
| `telegram_user_id` | BIGINT (PK) | Telegram user ID |
| `state` | VARCHAR(50) | Current conversation state |
| `payload` | JSON | State-specific data |
| `updated_at` | DATETIME | Last update timestamp |

## Quick Start

### Prerequisites

- Node.js 18+
- MySQL 8.0+
- Telegram Bot Token (from [@BotFather](https://t.me/BotFather))
- OpenAI API key (or compatible LLM API)

### Local Setup

1. Clone the repository:
   ```bash
   git clone <repo-url>
   cd telegram-reminder-bot
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create `.env` file from the example:
   ```bash
   cp .env.example .env
   ```

4. Fill in your secrets in `.env`:
   - `TELEGRAM_BOT_TOKEN` — your bot token
   - `LLM_API_KEY` — your OpenAI API key

5. Ensure MySQL is running and create the database:
   ```bash
   npm run migrate
   ```

6. Start the bot:
   ```bash
   npm start
   ```

### Docker Setup

1. Create `.env` file from the example:
   ```bash
   cp .env.example .env
   ```

2. Fill in your secrets in `.env`

3. Start with Docker Compose:
   ```bash
   docker compose up -d
   ```

   This starts both the MySQL database and the bot. The bot waits for MySQL to be healthy before starting.

4. View logs:
   ```bash
   docker compose logs -f bot
   ```

5. Stop:
   ```bash
   docker compose down
   ```

## Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TELEGRAM_BOT_TOKEN` | Yes | — | Telegram Bot API token |
| `LLM_API_KEY` | Yes | — | LLM API key |
| `LLM_MODEL` | No | `gpt-4o-mini` | LLM model name |
| `LLM_BASE_URL` | No | `https://api.openai.com/v1` | LLM API base URL |
| `LLM_MAX_RETRIES` | No | `3` | Max LLM retry attempts |
| `DB_HOST` | No | `localhost` | MySQL host |
| `DB_PORT` | No | `3306` | MySQL port |
| `DB_USER` | No | `root` | MySQL user |
| `DB_PASSWORD` | No | (empty) | MySQL password |
| `DB_NAME` | No | `reminder_bot` | MySQL database name |
| `TZ_DEFAULT` | No | `Europe/Moscow` | Default timezone |
| `REMINDER_CHECK_INTERVAL_MS` | No | `15000` | Reminder check interval (ms) |
| `LOG_LEVEL` | No | `info` | Log level (error, warn, info, debug) |

## Autodeploy (Bonus)

For automated deployment on a local VM, a GitHub Actions workflow or a simple Git hook can be used:

### Git Hook Approach

1. On the VM, set up a bare Git repository:
   ```bash
   mkdir -p /opt/reminder-bot.git
   cd /opt/reminder-bot.git
   git init --bare
   ```

2. Create a `post-receive` hook (`/opt/reminder-bot.git/hooks/post-receive`):
   ```bash
   #!/bin/bash
   TARGET="/opt/reminder-bot/app"
   GIT_DIR="/opt/reminder-bot.git"

   git --work-tree=$TARGET --git-dir=$GIT_DIR checkout -f main
   cd $TARGET
   npm ci --omit=dev
   docker compose down
   docker compose up -d --build
   ```

3. Make it executable:
   ```bash
   chmod +x /opt/reminder-bot.git/hooks/post-receive
   ```

4. Add the VM as a remote on your development machine:
   ```bash
   git remote add deploy ssh://user@vm-ip/opt/reminder-bot.git
   ```

5. Push to deploy:
   ```bash
   git push deploy main
   ```

No manual intervention required after the initial setup.

## License

MIT
