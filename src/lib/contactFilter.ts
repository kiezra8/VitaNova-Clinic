// Keeps patients and staff talking inside the app: phone numbers, email addresses and
// WhatsApp / Telegram links are not allowed in chat messages, in either direction.
// `hasContactInfo` is used to stop a message before it is sent; `maskContactInfo` hides
// anything that still reaches the screen (e.g. older messages) and is applied again
// right before a message is saved.

const MASK = '•••';

// 9 or more digits, allowing spaces, dots, dashes, brackets and a leading + between them
const PHONE = /\+?\d(?:[\s().-]*\d){8,}/g;
const EMAIL = /[A-Z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Z0-9-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[A-Z]{2,})+/gi;
const LINK = /(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|whatsapp\.com|t\.me|telegram\.me)\S*/gi;

export const hasContactInfo = (text: string) => {
  PHONE.lastIndex = 0;
  EMAIL.lastIndex = 0;
  LINK.lastIndex = 0;
  return PHONE.test(text) || EMAIL.test(text) || LINK.test(text);
};

export const maskContactInfo = (text: string) =>
  (text || '').replace(LINK, MASK).replace(EMAIL, MASK).replace(PHONE, MASK);
