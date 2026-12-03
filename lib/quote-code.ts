import { randomInt } from "crypto";
import { pgConstraintName, pgErrorCode, UNIQUE_VIOLATION } from "@/lib/db/pg-error";

// T-73 (BR-144): a quote's tracking code, "TWM-" and 6 characters drawn with crypto.randomInt from this
// alphabet, which has no 0, O, 1, or I. The unique index quotes_code_idx refuses a code that is taken.
export const QUOTE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const QUOTE_CODE_PREFIX = "TWM-";
export const QUOTE_CODE_LENGTH = 6;
export const QUOTE_CODE_INDEX = "quotes_code_idx";
// A draw that is taken is drawn again this many times. With 32^6 codes a second draw is already rare.
const QUOTE_CODE_TRIES = 20;

export function newQuoteCode() {
  let code = QUOTE_CODE_PREFIX;
  for (let index = 0; index < QUOTE_CODE_LENGTH; index += 1) code += QUOTE_CODE_ALPHABET[randomInt(QUOTE_CODE_ALPHABET.length)];
  return code;
}

// A typed code is trimmed and put in upper case before it is looked up. The code without "TWM-" is read too.
export function readQuoteCode(raw: string): string | null {
  const text = raw.trim().toUpperCase();
  const code = text.startsWith(QUOTE_CODE_PREFIX) ? text : `${QUOTE_CODE_PREFIX}${text}`;
  const body = code.slice(QUOTE_CODE_PREFIX.length);
  if (body.length !== QUOTE_CODE_LENGTH || [...body].some((letter) => !QUOTE_CODE_ALPHABET.includes(letter))) return null;
  return code;
}

// True when the database refused a row because its code is taken.
export function isCodeTaken(error: unknown) {
  if (pgErrorCode(error) !== UNIQUE_VIOLATION) return false;
  const name = pgConstraintName(error);
  return name === undefined || name === QUOTE_CODE_INDEX;
}

// Runs an insert with a new code and draws again when the unique index refuses the code. Inside a
// transaction, the caller runs the insert in a nested transaction (a savepoint), so a refused draw does
// not end the outer one.
export async function insertWithCode<Saved>(insert: (code: string) => Promise<Saved>): Promise<Saved> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await insert(newQuoteCode());
    } catch (error) {
      if (attempt >= QUOTE_CODE_TRIES || !isCodeTaken(error)) throw error;
    }
  }
}
