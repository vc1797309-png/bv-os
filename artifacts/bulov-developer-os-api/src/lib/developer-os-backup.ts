import { eq } from "drizzle-orm";
import {
  db,
  developerOsChannelsTable,
  developerOsContentTable,
  developerOsDealsTable,
  developerOsDocsTable,
  developerOsFinanceTable,
  developerOsProjectsTable,
  developerOsProjectTasksTable,
  developerOsSettingsTable,
  type DeveloperOsBackupStatus,
} from "@workspace/db";

type BackupOptions = {
  sendToTelegram?: boolean;
  pushToGithub?: boolean;
};

export type DeveloperOsBackupResult = {
  backup: {
    version: "1.0";
    createdAt: string;
    counts: Record<string, number>;
    data: Record<string, unknown[]>;
  };
  telegram: "success" | "skipped" | "error";
  github: "success" | "skipped" | "error";
  error: string | null;
};

function omskDateParts(date: Date) {
  const omsk = new Date(date.getTime() + 6 * 60 * 60 * 1000)
    .toISOString();
  return {
    date: omsk.slice(0, 10),
    stamp: omsk.slice(11, 16).replace(":", ""),
  };
}

function githubHeaders(token: string) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "BV-OS",
  };
}

function githubContentsPath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

async function verifyPrivateGithubRepo(
  repo: string,
  token: string,
): Promise<void> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new Error("GITHUB_BACKUP_REPO должен быть указан как owner/repo.");
  }
  const response = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: githubHeaders(token),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub проверка репозитория: HTTP ${response.status}.`);
  }
  const repository = (await response.json()) as { private?: boolean };
  if (repository.private !== true) {
    throw new Error("Репозиторий резервных копий должен быть закрытым.");
  }
}

async function githubFileSha(
  repo: string,
  path: string,
  token: string,
): Promise<string | undefined> {
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${githubContentsPath(path)}`,
    {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(`GitHub чтение файла: HTTP ${response.status}.`);
  }
  const payload = await response.json() as { sha?: string };
  return payload.sha;
}

async function githubPutFile(
  repo: string,
  path: string,
  token: string,
  content: string,
  message: string,
): Promise<void> {
  const sha = await githubFileSha(repo, path, token);
  const response = await fetch(
    `https://api.github.com/repos/${repo}/contents/${githubContentsPath(path)}`,
    {
      method: "PUT",
      headers: {
        ...githubHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message,
        content: Buffer.from(content, "utf8").toString("base64"),
        ...(sha ? { sha } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    throw new Error(`GitHub PUT ${response.status}`);
  }
}

export async function getDeveloperOsLastBackupStatus(): Promise<DeveloperOsBackupStatus | null> {
  const [row] = await db
    .select()
    .from(developerOsSettingsTable)
    .where(eq(developerOsSettingsTable.key, "last_backup_status"))
    .limit(1);
  if (!row) return null;
  return row.valueJson as DeveloperOsBackupStatus;
}

export async function createDeveloperOsBackup(
  options: BackupOptions = {},
): Promise<DeveloperOsBackupResult> {
  const [projects, projectTasks, docs, channels, deals, finance, content, settings] =
    await Promise.all([
      db.select().from(developerOsProjectsTable),
      db.select().from(developerOsProjectTasksTable),
      db.select().from(developerOsDocsTable),
      db.select().from(developerOsChannelsTable),
      db.select().from(developerOsDealsTable),
      db.select().from(developerOsFinanceTable),
      db.select().from(developerOsContentTable),
      db.select().from(developerOsSettingsTable),
    ]);

  const safeProjects = projects.map((project) => ({
    ...project,
    vaultEncrypted: project.vaultEncrypted
      ? "[ENCRYPTED_VAULT_OMITTED]"
      : null,
  }));
  const counts = {
    projects: safeProjects.length,
    projectTasks: projectTasks.length,
    docs: docs.length,
    channels: channels.length,
    deals: deals.length,
    finance: finance.length,
    content: content.length,
    settings: settings.length,
  };
  const totalEntities = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const createdAt = new Date().toISOString();
  const backup = {
    version: "1.0" as const,
    createdAt,
    counts,
    data: {
      projects: safeProjects,
      projectTasks,
      docs,
      channels,
      deals,
      finance,
      content,
      settings,
    },
  };
  const json = JSON.stringify(backup, null, 2);
  const parts = omskDateParts(new Date(createdAt));
  const filename = `bv-os-backup-${parts.date}-${parts.stamp}.json`;
  let telegram: "success" | "skipped" | "error" = "skipped";
  let github: "success" | "skipped" | "error" = "skipped";
  const errors: string[] = [];

  if (options.sendToTelegram === true) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (token && chatId) {
      try {
        const form = new FormData();
        form.append("chat_id", chatId);
        form.append(
          "caption",
          `Резервная копия BV OS\nПроектов: ${counts.projects}\nСделок: ${counts.deals}\nФинансов: ${counts.finance}\nДокументов: ${counts.docs}`,
        );
        form.append("document", new Blob([json], { type: "application/json" }), filename);
        const response = await fetch(
          `https://api.telegram.org/bot${token}/sendDocument`,
          {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!response.ok) throw new Error(`Telegram ${response.status}`);
        telegram = "success";
      } catch (error) {
        telegram = "error";
        errors.push(`Telegram: ${error instanceof Error ? error.message : "ошибка отправки"}`);
      }
    }
  }

  if (options.pushToGithub === true) {
    const token = process.env.GITHUB_BACKUP_TOKEN;
    const repo = process.env.GITHUB_BACKUP_REPO?.trim();
    if (token && repo) {
      try {
        await verifyPrivateGithubRepo(repo, token);
        await githubPutFile(
          repo,
          "backups/latest-backup.json",
          token,
          json,
          "backup: update latest BV OS dump",
        );
        await githubPutFile(
          repo,
          `backups/bv-os-backup-${parts.date}.json`,
          token,
          json,
          `backup: add BV OS dump ${parts.date}`,
        );
        github = "success";
      } catch (error) {
        github = "error";
        errors.push(`GitHub: ${error instanceof Error ? error.message : "ошибка загрузки"}`);
      }
    }
  }

  const status: DeveloperOsBackupStatus = {
    at: createdAt,
    telegram,
    github,
    counts,
    totalEntities,
    error: errors.length ? errors.join("; ") : null,
  };
  await db
    .insert(developerOsSettingsTable)
    .values({ key: "last_backup_status", valueJson: status })
    .onConflictDoUpdate({
      target: developerOsSettingsTable.key,
      set: { valueJson: status, updatedAt: new Date(createdAt) },
    });

  return { backup, telegram, github, error: status.error };
}
