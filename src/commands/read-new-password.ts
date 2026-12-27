import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

/** Asks for a new password twice in the terminal, without showing what is typed. */
export async function readNewPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("This command needs an interactive terminal");
  }

  const readline = createInterface({
    input: process.stdin,
    // Readline echoes the input here, so discard it.
    output: new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    }),
    terminal: true,
    // Otherwise the up arrow would fill in the first password when it is repeated.
    historySize: 0,
  });
  // Ctrl+C and Ctrl+D close readline, which would leave the question unanswered.
  const cancelled = new Promise<never>((_resolve, reject) => {
    readline.once("close", () => reject(new Error("Cancelled")));
  });
  const ask = async (prompt: string) => {
    process.stdout.write(prompt);
    try {
      return await Promise.race([readline.question(""), cancelled]);
    } finally {
      process.stdout.write("\n");
    }
  };

  try {
    const password = await ask("Password: ");
    const repeated = await ask("Repeat password: ");
    if (password !== repeated) {
      throw new Error("Passwords do not match");
    }
    return password;
  } finally {
    readline.close();
  }
}
