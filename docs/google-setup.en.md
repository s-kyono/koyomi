# Google setup guide

**English** | [日本語](google-setup.md)

You set up Google Cloud once and use the same client on all your devices. Names in the Google Cloud console may change over time.

## 1. Install the plugin

In Obsidian, go to **Settings → Community plugins → Browse**, search for **Koyomi for Google Calendar**, then install and enable it.

To install it manually, download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/s-kyono/koyomi/releases/latest) into `.obsidian/plugins/koyomi/` in your vault, and restart Obsidian.

## 2. Create a Google Cloud client

### For your own use: Personal mode

Open <https://console.cloud.google.com/auth/overview/personal> with the Google account whose calendar you want to use, and create a project.

Personal mode needs no app verification and shows no unverified app warning. It also avoids the seven-day sign-in limit for apps in testing ([Google's help page](https://support.google.com/cloud/answer/15549945?hl=en)).

### If Personal mode isn't available

Choose an audience in **Google Auth Platform**:

- **Google Workspace:** Internal
- **Personal Gmail:** External. While the app is in **Testing**, you have to reconnect every seven days. To avoid this, switch it to **In production**. Google then shows an unverified app warning when you sign in.

### Create the client

1. Choose **Web application** as the client type.
2. Under **Authorized redirect URIs**, add this exact URL:

   ```text
   https://s-kyono.github.io/gcal-dashboard-auth/callback.html
   ```

3. Note the client ID and client secret.
4. In **APIs & Services → Library**, enable **Google Calendar API**.

Never post your client secret in a chat, an issue, or a Git repository.

## 3. Connect each device

1. Open **Settings → Koyomi for Google Calendar**.
2. Enter your client ID and client secret. Leave the redirect page URL as it is.
3. Select **Connect to Google** and allow access in your browser.
4. Return to Obsidian. The message **Connected to Google** means that you're connected.

The client secret doesn't sync, so enter it once on each device.

## Troubleshooting

| Problem | What to check |
|:--|:--|
| `redirect_uri_mismatch` | The URL in Google Cloud exactly matches the one in the plugin's settings |
| The connection ends after about seven days | The audience isn't set to External and Testing |
| A message asks you to check the Calendar API | Google Calendar API is enabled. Wait a few minutes after you enable it |
| A different vault opens after sign-in | Close your other vaults and try again |
