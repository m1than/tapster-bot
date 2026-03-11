import { loadConfig } from '../config/index.js';
import { createLogger } from '../shared/logger.js';

const log = createLogger('bot');

const config = loadConfig();
const BOT_TOKEN = config.TELEGRAM_BOT_TOKEN;
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

// Web App URL — in production this is your deployed domain
// In dev, use ngrok or similar HTTPS tunnel
const WEB_APP_URL = process.env.WEB_APP_URL || 'https://tapster.example.com';

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number };
    text?: string;
    from?: { id: number; first_name: string; username?: string };
  };
}

async function callApi(method: string, body?: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json() as { ok: boolean; result?: unknown; description?: string };

  if (!data.ok) {
    log.error({ method, error: data.description }, 'Telegram API error');
    throw new Error(`Telegram API error: ${data.description}`);
  }

  return data.result;
}

async function setupMenuButton(): Promise<void> {
  await callApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Play Tapster',
      web_app: { url: WEB_APP_URL },
    },
  });
  log.info({ url: WEB_APP_URL }, 'Menu button set');
}

async function handleStart(chatId: number): Promise<void> {
  await callApi('sendMessage', {
    chat_id: chatId,
    text: '🎮 *Tapster* — tap to win!\n\nНажми кнопку ниже, чтобы начать игру.',
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: '🚀 Играть',
            web_app: { url: WEB_APP_URL },
          },
        ],
      ],
    },
  });
}

async function handleUpdate(update: TelegramUpdate): Promise<void> {
  const message = update.message;
  if (!message?.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

  if (text === '/start') {
    await handleStart(chatId);
    log.info({ chatId, userId: message.from?.id }, '/start command');
  }
}

async function pollUpdates(): Promise<void> {
  let offset = 0;

  log.info('Bot polling started');

  while (true) {
    try {
      const updates = await callApi('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message'],
      }) as TelegramUpdate[];

      for (const update of updates) {
        offset = update.update_id + 1;
        await handleUpdate(update).catch((err) => {
          log.error({ err, updateId: update.update_id }, 'Error handling update');
        });
      }
    } catch (err) {
      log.error({ err }, 'Polling error, retrying in 3s');
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function main(): Promise<void> {
  log.info({ webAppUrl: WEB_APP_URL }, 'Tapster Bot starting');

  // Set up the menu button
  await setupMenuButton();

  // Get bot info
  const me = await callApi('getMe') as { username: string; first_name: string };
  log.info({ botUsername: me.username }, 'Bot connected');

  // Start long polling
  await pollUpdates();
}

main().catch((err) => {
  log.fatal({ err }, 'Bot failed to start');
  process.exit(1);
});
