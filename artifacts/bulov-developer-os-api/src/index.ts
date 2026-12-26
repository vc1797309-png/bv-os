import express from "express";
import {
  createDeveloperOsBackup,
  getDeveloperOsLastBackupStatus,
} from "./lib/developer-os-backup";
import developerOsRouter from "./routes/developer-os";

const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer.");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
app.use("/api", developerOsRouter);
app.listen(port, "0.0.0.0", () => console.info("Bulov Developer OS API listening on port", port));

let backupCheckRunning = false;
async function checkScheduledBackup(): Promise<void> {
  if (backupCheckRunning) return;
  backupCheckRunning = true;
  try {
    const status = await getDeveloperOsLastBackupStatus();
    const lastBackupAt = status?.at ? new Date(status.at).getTime() : 0;
    if (!lastBackupAt || Date.now() - lastBackupAt >= 23 * 60 * 60 * 1000) {
      await createDeveloperOsBackup({
        sendToTelegram: true,
        pushToGithub: true,
      });
    }
  } catch (error) {
    console.error("Scheduled Bulov Developer OS backup failed:", error);
  } finally {
    backupCheckRunning = false;
  }
}

setTimeout(() => void checkScheduledBackup(), 60_000).unref();
setInterval(() => void checkScheduledBackup(), 60 * 60 * 1000).unref();
