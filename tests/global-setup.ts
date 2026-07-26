import { execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { TEST_DATABASE_URL } from "./env";

const dbPath = TEST_DATABASE_URL.replace(/^file:/, "");

export default async function setup() {
  mkdirSync("./tests/.tmp", { recursive: true });
  if (existsSync(dbPath)) rmSync(dbPath);
  if (existsSync(`${dbPath}-journal`)) rmSync(`${dbPath}-journal`);

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "inherit",
  });

  return async () => {
    if (existsSync(dbPath)) rmSync(dbPath);
    if (existsSync(`${dbPath}-journal`)) rmSync(`${dbPath}-journal`);
  };
}
