export function keepState(authTime, now) {
  if (!Number.isSafeInteger(authTime) || authTime <= 0 ||
      !Number.isSafeInteger(now) || authTime - now > 5) return "bad";
  return "keep";
}
