import { fileURLToPath } from "node:url";
import express from "express";
import {
  createDeveloperOsBackup,
  getDeveloperOsLastBackupStatus,
} from "./lib/developer-os-backup";
import { backfillDeveloperOsLegacyLeadCodes } from "./lib/developer-os-service";
import developerOsRouter from "./routes/developer-os";
import { startDeveloperOsHealthKeepAlive } from "./lib/developer-os-health-scheduler";

const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port <= 0) throw new Error("PORT must be a positive integer.");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
app.use("/api", developerOsRouter);
app.use("/bv-os/api", developerOsRouter);

if (process.env.NODE_ENV === "production") {
  const frontendDist = fileURLToPath(
    new URL("../../bulov-developer-os/dist/public", import.meta.url),
  );
  const frontendIndex = fileURLToPath(
    new URL("../../bulov-developer-os/dist/public/index.html", import.meta.url),
  );
  app.use("/bv-os", express.static(frontendDist));
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (
      req.path === "/api" ||
      req.path.startsWith("/api/") ||
      (req.method !== "GET" && req.method !== "HEAD")
    ) {
      next();
      return;
    }
    res.sendFile(frontendIndex);
  });
}

async function startServer(): Promise<void> {
  await backfillDeveloperOsLegacyLeadCodes();
  app.listen(port, "0.0.0.0", () => {
    console.info("BV OS API listening on port", port);
    startDeveloperOsHealthKeepAlive();
  });
}

void startServer().catch(() => {
  console.error("Failed to prepare BV OS lead status schema.");
  process.exit(1);
});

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
    console.error("Scheduled BV OS backup failed:", error);
  } finally {
    backupCheckRunning = false;
  }
}

setTimeout(() => void checkScheduledBackup(), 60_000).unref();
setInterval(() => void checkScheduledBackup(), 60 * 60 * 1000).unref();
