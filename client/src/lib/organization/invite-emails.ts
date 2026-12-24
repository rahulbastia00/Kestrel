const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

export type ParsedInviteEmails = {
  emails: string[];
  error: string;
};

export function parseInviteEmails(raw: string): ParsedInviteEmails {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const emails = Array.from(new Set(tokens));
  if (emails.length === 0) return { emails, error: "Enter at least one email address." };
  if (emails.length > 100) {
    return { emails, error: "Enter 100 or fewer email addresses at a time." };
  }
  const invalid = emails.find(
    (email) => email.length > 254 || !EMAIL_PATTERN.test(email),
  );
  if (invalid) return { emails, error: `“${invalid}” isn’t a valid email address.` };
  return { emails, error: "" };
}
