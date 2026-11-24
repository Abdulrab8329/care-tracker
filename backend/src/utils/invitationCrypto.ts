import crypto from 'crypto';

// Unambiguous Base-32 alphanumeric character set (excludes 0, O, 1, I, L)
const CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 8;

/**
 * Generate a cryptographically secure, human-readable invitation code.
 * Format: CT-XXXX-XXXX (e.g. CT-8K4P-92MX)
 */
export function generateInvitationCode(): string {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CHARSET[bytes[i] % CHARSET.length];
  }
  // Group into CT-XXXX-XXXX for elder & family readability
  return `CT-${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Normalize an invitation code for lookup and hashing.
 * Strips hyphens, whitespace, and forces uppercase.
 * Example: ' ct - 8k4p-92mx ' -> 'CT8K4P92MX'
 */
export function normalizeInvitationCode(rawCode: string): string {
  return rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/**
 * Compute SHA-256 hash of a normalized invitation code.
 * Stored in PostgreSQL to ensure no plaintext codes reside in the database.
 */
export function hashInvitationCode(normalizedCode: string): string {
  return crypto.createHash('sha256').update(normalizedCode).digest('hex');
}

/**
 * Format a normalized code into standard display representation: CT-XXXX-XXXX
 */
export function formatInvitationCodeDisplay(normalizedCode: string): string {
  const clean = normalizeInvitationCode(normalizedCode);
  if (clean.startsWith('CT') && clean.length === 10) {
    return `CT-${clean.slice(2, 6)}-${clean.slice(6)}`;
  }
  if (clean.length === 8) {
    return `CT-${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}
