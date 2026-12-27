// Until accounts exist, every visitor is a guest with a random ID in an HTTP-only cookie.
export const GUEST_COOKIE = "north_guest";
export const isGuestId = (value: string | undefined): value is string => /^[0-9a-f-]{36}$/.test(value ?? "");
