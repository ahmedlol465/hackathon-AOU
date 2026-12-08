import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import console from "node:console";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
import net from "node:net";
import pg from "pg";

// A dedicated development cluster. Never changes the installed PostgreSQL service.
const root = fileURLToPath(new URL("../", import.meta.url));
const home = path.join(root, ".local", "postgres");
const data = path.join(home, "data");
const envFile = path.join(root, ".env");
const settingsFile = path.join(home, "settings.json");
const command = process.argv[2] ?? "start";
if (!["start", "stop", "status"].includes(command)) throw new Error("Use start, stop or status");
const settings = fs.existsSync(settingsFile)
  ? JSON.parse(fs.readFileSync(settingsFile, "utf8"))
  : { port: 5433, user: "mysm", database: "mysm_local" };
const bin = process.env.PG_BIN ?? (process.platform === "win32" ? "C:\\Program Files\\PostgreSQL\\17\\bin" : "");
const executable = name => path.join(bin, `${name}${process.platform === "win32" ? ".exe" : ""}`);
const options = { windowsHide: true, encoding: "utf8", timeout: 30000 };
// PostgreSQL can inherit pipe handles on Windows after pg_ctl exits; use its log file instead.
const run = (name, args) => execFileSync(executable(name), args, { ...options, stdio: name === "pg_ctl" && args[0] === "start" ? "ignore" : "pipe" });
const running = () => spawnSync(executable("pg_ctl"), ["status", "-D", data], options).status === 0;

if (command === "stop") {
  if (fs.existsSync(path.join(data, "PG_VERSION")) && running()) run("pg_ctl", ["stop", "-D", data, "-m", "fast", "-w"]);
  console.log("Project PostgreSQL stopped. Saved data is retained.");
} else if (command === "status") {
  console.log(running() ? `Project PostgreSQL is running on 127.0.0.1:${settings.port}` : "Project PostgreSQL is stopped");
} else {
  fs.mkdirSync(home, { recursive: true });
  if (!running()) {
    await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once("error", () => reject(new Error(`Port ${settings.port} is occupied; no server or credentials were changed`)));
      probe.listen(settings.port, "127.0.0.1", () => probe.close(resolve));
    });
  }
  if (!fs.existsSync(path.join(data, "PG_VERSION"))) {
    if (!fs.existsSync(envFile)) throw new Error("Create .env before initializing the project database");
    const existingEnv = fs.readFileSync(envFile, "utf8");
    if (fs.existsSync(data) && fs.readdirSync(data).length) throw new Error("Database directory is not empty; refusing to overwrite it");
    const password = randomBytes(32).toString("base64url");
    const passwordFile = path.join(home, "init-password.tmp");
    fs.writeFileSync(passwordFile, password, { mode: 0o600, flag: "wx" });
    try {
      run("initdb", ["-D", data, "-U", settings.user, "--pwfile", passwordFile, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"]);
      const uri = `postgresql://${settings.user}:${password}@127.0.0.1:${settings.port}/${settings.database}`;
      const update = (text, key, value) => new RegExp(`^${key}=.*$`, "m").test(text)
        ? text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`)
        : `${text.trimEnd()}\n${key}=${value}\n`;
      let nextEnv = update(existingEnv, "DATABASE_URL", uri);
      // The standard Windows installation does not include the optional pgvector extension.
      if (!fs.existsSync(path.resolve(bin, "..", "share", "extension", "vector.control"))) nextEnv = update(nextEnv, "SKIP_VECTOR", "1");
      fs.writeFileSync(envFile, nextEnv, { mode: 0o600 });
      fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
    } finally {
      fs.unlinkSync(passwordFile);
    }
  }
  if (!running()) run("pg_ctl", ["start", "-D", data, "-l", path.join(home, "server.log"), "-o", `-h 127.0.0.1 -p ${settings.port}`, "-w"]);
  const env = parseEnv(fs.readFileSync(envFile, "utf8"));
  const uri = new URL(env.DATABASE_URL);
  if (uri.hostname !== "127.0.0.1" || Number(uri.port) !== settings.port || decodeURIComponent(uri.username) !== settings.user || decodeURIComponent(uri.pathname.slice(1)) !== settings.database) {
    throw new Error(".env points to another database. It was not overwritten; restore the project connection to use this cluster.");
  }
  uri.pathname = "/postgres";
  const client = new pg.Client({ connectionString: uri.href, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    if (!(await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [settings.database])).rowCount) {
      const { rows } = await client.query("SELECT format('CREATE DATABASE %I OWNER %I', $1::text, $2::text) AS statement", [settings.database, settings.user]);
      await client.query(rows[0].statement);
    }
    console.log(`Project database ${settings.database} is ready at 127.0.0.1:${settings.port}. Credentials are stored only in .env.`);
  } finally {
    await client.end();
  }
}
