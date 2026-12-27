import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

interface Cost {
  memory: number;
  passes: number;
  parallelism: number;
}

const currentCost: Cost = { memory: 19456, passes: 2, parallelism: 1 };
const saltLength = 16;
const hashLength = 32;

// Matches no password. It makes a check without an employee cost as much as a real one.
const decoyHash = encode(
  currentCost,
  randomBytes(saltLength),
  randomBytes(hashLength),
);

/** Hashes a password with argon2id. The result includes the parameters and the salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const hash = await derive(password, currentCost, salt, hashLength);
  return encode(currentCost, salt, hash);
}

/**
 * Checks a password against a hash from `hashPassword`. Without a hash it does
 * the same work and returns false, so that timing does not reveal the difference.
 */
export async function verifyPassword(
  password: string,
  passwordHash: string | undefined,
): Promise<boolean> {
  const { cost, salt, hash } = decode(passwordHash ?? decoyHash);
  const actual = await derive(password, cost, salt, hash.length);
  return timingSafeEqual(actual, hash) && passwordHash !== undefined;
}

function derive(password: string, cost: Cost, salt: Buffer, length: number) {
  return argon2Async("argon2id", {
    ...cost,
    message: password,
    nonce: salt,
    tagLength: length,
  });
}

// $argon2id$m=<memory>,t=<passes>,p=<parallelism>$<salt>$<hash>
function encode(cost: Cost, salt: Buffer, hash: Buffer): string {
  const parameters = `m=${cost.memory},t=${cost.passes},p=${cost.parallelism}`;
  return `$argon2id$${parameters}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

function decode(passwordHash: string) {
  const match =
    /^\$argon2id\$m=(\d+),t=(\d+),p=(\d+)\$([\w-]+)\$([\w-]+)$/.exec(
      passwordHash,
    );
  if (!match) {
    throw new Error("A stored password hash has an unknown format");
  }
  const [, memory, passes, parallelism, salt, hash] = match;
  return {
    cost: {
      memory: Number(memory),
      passes: Number(passes),
      parallelism: Number(parallelism),
    },
    salt: Buffer.from(salt!, "base64url"),
    hash: Buffer.from(hash!, "base64url"),
  };
}
