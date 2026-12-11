// The chat apps' crawlers that fetch a link's preview (Discord, WhatsApp, X…): lib/share.ts answers them
// with the preview alone, and next.config.ts gives them the page's metadata up front (htmlLimitedBots).
// Readers in those apps' own browsers are readers: "Pinterest/iOS" is not "Pinterestbot".

export const PREVIEW_BOTS =
  /discordbot|twitterbot|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|linkedinbot|skypeuripreview|redditbot|embedly|pinterestbot|vkshare|iframely/i

export const isPreviewBot = (userAgent: string | null) => !!userAgent && PREVIEW_BOTS.test(userAgent)
