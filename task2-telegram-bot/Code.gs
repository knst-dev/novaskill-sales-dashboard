/**
 * Standalone Google Apps Script для Задачи №2 (LENIVINS.AI).
 * Принимает сообщения от Telegram-бота через webhook и записывает email
 * на лист «Задача 2» указанной Google Таблицы.
 *
 * Секреты хранятся в Project Settings -> Script Properties:
 * - BOT_TOKEN       : токен бота из @BotFather
 * - SPREADSHEET_ID  : ID Google Таблицы (из URL между /d/ и /edit)
 * - WEB_APP_URL     : URL развернутого Web App (нужен для setupWebhook)
 * - WEBHOOK_SECRET  : (создается автоматически в setupWebhook)
 */

const SHEET_NAME = 'Задача 2';
const MAX_EMAIL_LENGTH = 254;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}/;

function getProp_(key, required) {
  const val = PropertiesService.getScriptProperties().getProperty(key);
  if (required && !val) {
    throw new Error('Не задано свойство скрипта: ' + key);
  }
  return val || '';
}

/**
 * Защита от Google Sheets Formula Injection:
 * строки, начинающиеся с =, +, -, @ или табуляции, помечаются как чистый текст.
 */
function sanitizeCell_(value) {
  const str = String(value == null ? '' : value).trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function formatMoscowTime_(date) {
  return Utilities.formatDate(date, 'Europe/Moscow', 'yyyy-MM-dd HH:mm:ss');
}

function sendTelegramMessage_(chatId, text) {
  const token = getProp_('BOT_TOKEN', true);
  const url = 'https://api.telegram.org/bot' + token + '/sendMessage';
  UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text: text,
      disable_web_page_preview: true,
    }),
    muteHttpExceptions: true,
  });
}

function appendEmailToSheet_(email, senderLabel) {
  const spreadsheetId = getProp_('SPREADSHEET_ID', true);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.openById(spreadsheetId);
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
    }

    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Email', 'Дата и время (МСК)', 'Отправитель']);
      sheet.getRange(1, 1, 1, 3).setFontWeight('bold');
    }

    const row = [
      sanitizeCell_(email),
      formatMoscowTime_(new Date()),
      sanitizeCell_(senderLabel),
    ];

    const nextRow = sheet.getLastRow() + 1;
    const targetRange = sheet.getRange(nextRow, 1, 1, row.length);
    targetRange.setNumberFormat('@');
    targetRange.setValues([row]);
  } finally {
    lock.releaseLock();
  }
}

function isDuplicateUpdate_(updateId) {
  if (!updateId) return false;
  const key = 'tg_upd_' + String(updateId);
  const cache = CacheService.getScriptCache();
  if (cache.get(key)) {
    return true;
  }
  cache.put(key, '1', 21600); // 6 часов
  return false;
}

/**
 * Точка входа для Telegram Webhook (HTTP POST).
 * Используем HtmlService вместо ContentService: ContentService возвращает 302 Redirect,
 * который Telegram не принимает и начинает бесконечно повторять одно и то же сообщение.
 */
function doPost(e) {
  try {
    const expectedSecret = getProp_('WEBHOOK_SECRET', false);
    const receivedSecret = (e && e.parameter && e.parameter.secret) ? String(e.parameter.secret) : '';
    if (expectedSecret && receivedSecret !== expectedSecret) {
      return HtmlService.createHtmlOutput('forbidden');
    }

    if (!e || !e.postData || !e.postData.contents) {
      return HtmlService.createHtmlOutput('ok');
    }

    const update = JSON.parse(e.postData.contents);
    if (isDuplicateUpdate_(update.update_id)) {
      return HtmlService.createHtmlOutput('ok');
    }

    const msg = update.message || update.edited_message;
    if (!msg || !msg.chat || !msg.chat.id) {
      return HtmlService.createHtmlOutput('ok');
    }

    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();

    if (text === '/start' || text === '/help') {
      sendTelegramMessage_(
        chatId,
        'Привет! Отправь любой email (например, test@example.com), и я сразу сохраню его на лист «Задача 2» в Google Таблице.'
      );
      return HtmlService.createHtmlOutput('ok');
    }

    const match = text.match(EMAIL_REGEX);
    if (!match) {
      sendTelegramMessage_(
        chatId,
        'Не вижу корректный email в сообщении. Пришли адрес в формате name@domain.com, и я запишу его в таблицу.'
      );
      return HtmlService.createHtmlOutput('ok');
    }

    const email = match[0].slice(0, MAX_EMAIL_LENGTH);
    const from = msg.from || {};
    const senderLabel = from.username
      ? '@' + from.username
      : [from.first_name, from.last_name].filter(Boolean).join(' ') || ('id:' + chatId);

    appendEmailToSheet_(email, senderLabel);
    sendTelegramMessage_(
      chatId,
      'Готово! Email ' + email + ' записан на лист «' + SHEET_NAME + '».'
    );
  } catch (err) {
    console.error('doPost error:', err);
  }

  // HtmlService возвращает прямой 200 OK (без 302 редиректа), чтобы Telegram не повторял доставку
  return HtmlService.createHtmlOutput('ok');
}

function doGet() {
  return HtmlService.createHtmlOutput('Telegram bot webhook is running.');
}

/**
 * Запустить один раз из редактора Apps Script после публикации Web App.
 */
function setupWebhook() {
  const token = getProp_('BOT_TOKEN', true);
  const webAppUrl = getProp_('WEB_APP_URL', true).trim();

  let secret = getProp_('WEBHOOK_SECRET', false);
  if (!secret) {
    secret = Utilities.getUuid().replace(/-/g, '');
    PropertiesService.getScriptProperties().setProperty('WEBHOOK_SECRET', secret);
  }

  const sep = webAppUrl.indexOf('?') === -1 ? '?' : '&';
  const targetUrl = webAppUrl + sep + 'secret=' + encodeURIComponent(secret);

  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/setWebhook', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      url: targetUrl,
      allowed_updates: ['message'],
      drop_pending_updates: true,
    }),
    muteHttpExceptions: true,
  });

  Logger.log(resp.getContentText());
}

/**
 * Проверить статус webhook и наличие ошибок доставки.
 */
function checkWebhook() {
  const token = getProp_('BOT_TOKEN', true);
  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getWebhookInfo');
  Logger.log(resp.getContentText());
}

/**
 * Отключить бота после завершения проверки тестового.
 */
function removeWebhook() {
  const token = getProp_('BOT_TOKEN', true);
  const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/deleteWebhook');
  Logger.log(resp.getContentText());
}

/**
 * Локальный тест записи в таблицу (заодно запросит доступ к Google Таблице).
 */
function testAppendLocally() {
  appendEmailToSheet_('test.check@example.com', 'local-self-test');
  Logger.log('Тестовая строка добавлена на лист: ' + SHEET_NAME);
}
