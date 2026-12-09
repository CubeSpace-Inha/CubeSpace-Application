// 호스트 경계까지 비교해 이름이 비슷한 다른 사이트에 도안을 적용하지 않는다.
const sites = new Map(
  Object.entries({
    "youtube.com": "YouTube",
    "youtu.be": "YouTube",
    "netflix.com": "Netflix",
    "twitch.tv": "Twitch",
    "claude.ai": "Claude",
    "chatgpt.com": "ChatGPT",
    "chat.openai.com": "ChatGPT",
    "gemini.google.com": "Gemini",
    "figma.com": "Figma",
    "notion.so": "Notion",
    "notion.com": "Notion",
    "spotify.com": "Spotify",
    "slack.com": "Slack",
    "discord.com": "Discord",
    "teams.microsoft.com": "Teams",
    "teams.cloud.microsoft": "Teams",
    "outlook.live.com": "Outlook",
    "outlook.office.com": "Outlook",
    "outlook.office365.com": "Outlook",
    "web.telegram.org": "Telegram",
    "web.whatsapp.com": "WhatsApp",
    "zoom.us": "Zoom",
    "steampowered.com": "Steam",
  }),
);

export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export async function activeIcons(tabs, favicon) {
  if (tabs.length > 64) return [];
  const icons = await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.active || tab.incognito || !tab.title?.trim() || !URL.canParse(tab.url)) return null;
      const url = new URL(tab.url);
      if (!["http:", "https:"].includes(url.protocol)) return null;
      const title = new TextEncoder().encode(tab.title.normalize("NFC").trim());
      const titleHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", title)));
      const site = [...sites].find(([name]) => url.hostname === name || url.hostname.endsWith("." + name))?.[1];
      const rgba = tab.favIconUrl ? await favicon(tab.url) : undefined;
      return { titleHash, ...(site && { site }), ...(rgba && { rgba }) };
    }),
  );
  return icons.filter(Boolean);
}
