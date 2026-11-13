# Notifications

## How it works

When an event happens, its notifications are written to the `Notification` **outbox** in the same database transaction. Events are:

- booking received or confirmed
- booking changed
- booking cancelled
- reminder
- staff alerts

The **worker** (`python manage.py run_worker`) then:

- delivers due messages, retrying with exponential back-off (up to `NOTIFICATION_MAX_ATTEMPTS`)
- schedules reminders `reminder_hours_before` each appointment. Bookings made inside that window already got a confirmation, so they don't get a separate reminder.

Every message is visible to the salon owner in **Settings → Notifications → Delivery log**, with its status:

| Status | Meaning |
|---|---|
| `sent` | Delivered to the provider |
| `pending` | Queued or retrying |
| `failed` | Gave up after the maximum attempts (the error is shown) |
| `skipped` | **The channel is not configured** — e.g. no mail server or no Telegram token. Integrations never pretend to work. |

Messages are written in the customer's booking language (ka/en/ru). Staff alerts use the salon's default language.

## Email

There are two options:

1. **Platform mail server.** Set in `.env`: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `DEFAULT_FROM_EMAIL`. Any SMTP provider works (Postmark, Amazon SES, Mailgun, Google Workspace…). Configure SPF and DKIM for the sending domain.
2. **The salon's own server.** Set per salon under **Settings → Notifications → Own mail server**: host, port, username, password (encrypted at rest), from address.

`EMAIL_DELIVERY=console` prints emails to the worker log instead. This is for development only.

Customer emails go out only when the customer left an email address. Staff alerts go to the addresses in **Staff alert emails**.

## Telegram (staff alerts)

1. In Telegram, talk to **@BotFather** → `/newbot` and copy the **bot token**.
2. Add the bot to the salon's staff group and send any message in the group.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id` (group IDs are negative, e.g. `-1001234567890`).
4. In **Settings → Notifications**, turn on Telegram, paste the token and chat ID, save, then press **Send test · Telegram**.

## WhatsApp Business (customer messages)

WhatsApp only allows businesses to start a conversation with **pre-approved message templates**.

1. Create a Meta Business account and a WhatsApp Business app (Cloud API) at developers.facebook.com.
2. Add the salon's phone number. Copy its **Phone number ID** and create a **permanent access token** (System User with `whatsapp_business_messaging`).
3. Create and get approval for up to three templates (confirmation, reminder, cancellation) in each language you use. The body must take **five parameters in this order:**
   1. customer name
   2. service
   3. date & time
   4. specialist
   5. booking code

   Example: *"Hi {{1}}, your {{2}} on {{3}} with {{4}} is confirmed. Code: {{5}}."*
4. In **Settings → Notifications**, turn on WhatsApp and enter the phone number ID, the access token (encrypted at rest) and the template names. The template language code is the booking language (`ka`, `en`, `ru`); create template translations with those codes.

The Graph API base URL can be changed with `WHATSAPP_API_BASE` (default `https://graph.facebook.com/v21.0`).

## What still requires credentials

The integration code is complete. Each channel works as soon as its credentials exist:

| Channel | Needs |
|---|---|
| Email | SMTP account (platform-wide or per salon) |
| Telegram | Bot token + chat ID per salon |
| WhatsApp | Meta WhatsApp Business account, phone number ID, access token, approved templates |
