import { checkDeveloperOsProjectHealth } from "./developer-os-service";

const keepAliveIntervalMs = 15 * 60 * 1000;
let scheduler: ReturnType<typeof setInterval> | undefined;
let checkInProgress = false;

export function startDeveloperOsHealthKeepAlive(): void {
  if (scheduler) return;

  const runHealthCheck = async (): Promise<void> => {
    if (checkInProgress) {
      console.warn("Skipping overlapping BV OS keep-alive check");
      return;
    }

    checkInProgress = true;
    try {
      const { results } = await checkDeveloperOsProjectHealth(undefined, {
        keepAliveOnly: true,
        seedIfNeeded: false,
      });
      console.info("BV OS keep-alive check completed", {
        checked: results.length,
        failed: results.filter((result) => result.status === "error").length,
      });
    } catch {
      console.error("BV OS keep-alive check failed");
    } finally {
      checkInProgress = false;
    }
  };

  scheduler = setInterval(() => {
    void runHealthCheck();
  }, keepAliveIntervalMs);
  scheduler.unref?.();

  console.info("BV OS keep-alive scheduler started", { intervalMinutes: 15 });
  void runHealthCheck();
}
