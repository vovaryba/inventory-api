import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";

function exitWithError(error: unknown): never {
  console.error("Failed to start the server:", error);
  process.exit(1);
}

try {
  const config = loadConfig(process.env);
  const db = openDatabase(config.databasePath);

  const app = createApp({ db, trustProxy: config.trustProxy });
  app.listen(config.port, (error) => {
    if (error) {
      exitWithError(error);
    }
    console.log(`Server is listening on port ${config.port}`);
  });
} catch (error) {
  exitWithError(error);
}
