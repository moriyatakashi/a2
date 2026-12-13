export const KEEP_SECONDS = 86400;

export function keepState(authTime, now) {
  if (!Number.isSafeInteger(authTime) || !Number.isSafeInteger(now) || authTime - now > 5) return "bad";
  return now - authTime > KEEP_SECONDS ? "expired" : "keep";
}
