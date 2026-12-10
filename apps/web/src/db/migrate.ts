import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./index";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  console.log("[db] Running additive SQL migrations...");
  try {
    await pool.query("CREATE EXTENSION IF NOT EXISTS vector;");

    const drizzleDir = path.resolve(__dirname, "../../drizzle");
    const sqlFiles = fs
      .readdirSync(drizzleDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    // Check if base user table already exists on live database
    const existingCheck = await pool.query(
      `SELECT to_regclass('public."user"') AS user_table;`
    );
    const hasBaseSchema = Boolean(existingCheck.rows[0]?.user_table);

    for (const file of sqlFiles) {
      if (file.startsWith("0000_") && hasBaseSchema) {
        console.log(`[db] Skipping ${file} (base schema already present).`);
        continue;
      }
      const fullPath = path.join(drizzleDir, file);
      const sql = fs.readFileSync(fullPath, "utf8");
      console.log(`[db] Applying ${file}...`);
      await pool.query(sql);
    }

    console.log("[db] Migrations applied successfully!");
  } catch (error) {
    console.error("[db] Migration error:", error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigrations();
