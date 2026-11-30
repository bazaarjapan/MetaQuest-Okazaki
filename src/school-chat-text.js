export const SCHOOL_CHAT_MESSAGE_LIMIT = 160;
export const SCHOOL_CHAT_COOLDOWN_MS = 1000;

export function normalizeSchoolChatMessage(value) {
  if (typeof value !== "string" || value.length > SCHOOL_CHAT_MESSAGE_LIMIT * 4) return null;
  const message = value.trim();
  if (/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(message) ||
      !/[^\p{Default_Ignorable_Code_Point}\p{White_Space}\p{M}]/u.test(message) ||
      [...message].length > SCHOOL_CHAT_MESSAGE_LIMIT) return null;
  return message;
}

export const validSchoolChatRequestId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(value);
