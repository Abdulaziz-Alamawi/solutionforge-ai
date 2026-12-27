export const PASSWORD_HINT = "Use 10–128 characters, including at least one letter and one number.";

export function passwordError(password: string, confirmation?: string): string | null {
  if (password.length < 10 || password.length > 128) return "Password must contain 10 to 128 characters.";
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
    return "Password must contain at least one letter and one number.";
  }
  if (confirmation !== undefined && password !== confirmation) return "The passwords do not match.";
  return null;
}

export function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/dashboard";
  if (/^\/(login|register|setup|forgot-password|reset-password|verify-email)(\/|\?|$)/.test(value)) return "/dashboard";
  return value;
}
