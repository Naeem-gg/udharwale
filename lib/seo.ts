export const SITE_URL = 'https://udharwaale.vercel.app';
export const SITE_NAME = 'Udharwale';
export const SITE_CREATOR = 'Naeem Navjivan';
/** Public maker handle shown across the product. */
export const SITE_HANDLE = 'Naeem9g1';
export const SITE_CREATOR_LINE = `${SITE_CREATOR} (${SITE_HANDLE})`;
export const SITE_CREDIT_LINE = `${SITE_NAME} by ${SITE_CREATOR_LINE}`;
export const SITE_BUILT_BY = `Built by ${SITE_CREATOR_LINE}`;
/** Primary brand mark (PWA / UI / share receipts). */
export const SITE_ICON = '/icons/udharwale-512.png';
export const SITE_ICON_192 = '/icons/udharwale-192.png';
export const SITE_FAVICON = '/favicon.ico';

export const DEFAULT_DESCRIPTION =
  `Free personal khata book by ${SITE_CREATOR_LINE} — track money you gave, money you got, settlements, and WhatsApp reminders. Private and simple.`;

export const APP_SHARE_TITLE = `Try ${SITE_NAME}`;

export const APP_SHARE_TEXT =
  `I'm using ${SITE_NAME} to track money with friends — free personal khata, private and simple.`;

/** Short invite for WhatsApp / clipboard (includes URL). */
export function getAppShareMessage(url = SITE_URL) {
  return `${APP_SHARE_TEXT}\n\n${url}`;
}

/** Chat link share: intro → link → short product promo (link appears once). */
export function getChatShareMessage(shareUrl: string) {
  return [
    `Hi! I've shared a link where you can see our balances on ${SITE_NAME}:`,
    '',
    shareUrl,
    '',
    `${SITE_NAME} is a simple personal khata — track money with friends, privately. Free to use for now.`,
  ].join('\n');
}

export function absoluteUrl(path = '/') {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${SITE_URL}${normalized === '/' ? '' : normalized}`;
}
