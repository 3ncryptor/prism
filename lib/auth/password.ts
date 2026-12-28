import bcrypt from "bcryptjs";

export const MIN_PASSWORD_LENGTH = 8;
const HASH_ROUNDS = 10;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, HASH_ROUNDS);
}
