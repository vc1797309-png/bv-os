import { randomInt, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  commercialProposalsTable,
  db,
  developerOsChannelsTable,
  developerOsContentTable,
  developerOsDealsTable,
  developerOsDocsTable,
  developerOsFinanceTable,
  developerOsNotificationEventsTable,
  developerOsProjectsTable,
  developerOsProjectTasksTable,
  developerOsSettingsTable,
  type DeveloperOsAvailability,
  type DeveloperOsUtmEntry,
} from "@workspace/db";
import {
  decryptVault,
  encryptVault,
  hasDeveloperOsEncryptionKey,
} from "./developer-os-auth";
import { sendDeveloperOsTelegramMessage } from "./developer-os-integrations";
import { DeveloperOsServiceError } from "./developer-os-errors";
import {
  contactDetailsFromLead,
  createDeveloperOsFollowupForDeal,
  upsertDeveloperOsContact,
} from "./developer-os-v2-service";

type ProjectRow = typeof developerOsProjectsTable.$inferSelect;
type ProjectTaskRow = typeof developerOsProjectTasksTable.$inferSelect;
type DocRow = typeof developerOsDocsTable.$inferSelect;
type ChannelRow = typeof developerOsChannelsTable.$inferSelect;
type DealRow = typeof developerOsDealsTable.$inferSelect;
type FinanceRow = typeof developerOsFinanceTable.$inferSelect;
type ContentRow = typeof developerOsContentTable.$inferSelect;
type ProjectVault = {
  demoCredentials: Array<{ role: string; username: string; password: string }>;
  environmentVariables: Array<{ key: string; value: string }>;
};
type HealthCheckItem = {
  projectId: string;
  projectName: string;
  url: string;
  status: "ok" | "error";
  httpStatus: number | null;
  responseMs: number | null;
  error: string | null;
};

type HealthFailureState = {
  consecutiveFailures: number;
  notified: boolean;
};

const healthFailureStates = new Map<string, HealthFailureState>();

const tariffPrices: Record<string, number> = {
  landing_9k: 9_000,
  company_16k: 16_000,
  catalog_24k: 24_000,
  portal_30k: 30_000,
  crm_38k: 38_000,
  custom: 0,
};

const developerOsLeadCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

class DeveloperOsLeadCodeCollisionError extends Error {
  constructor() {
    super("Developer OS lead code already exists.");
    this.name = "DeveloperOsLeadCodeCollisionError";
  }
}

function generateDeveloperOsLeadCode(): string {
  const suffix = Array.from(
    { length: 4 },
    () => developerOsLeadCodeAlphabet[randomInt(developerOsLeadCodeAlphabet.length)],
  ).join("");
  return `OMSK-${suffix}`;
}

const emptyVault: ProjectVault = {
  demoCredentials: [],
  environmentVariables: [],
};

const defaultAvailability: DeveloperOsAvailability = {
  isAvailable: true,
  freeSlots: 2,
  nextWindowText: "Ближайший старт: через 2 дня",
};

export async function getDeveloperOsAvailability(): Promise<DeveloperOsAvailability> {
  const [row] = await db
    .select()
    .from(developerOsSettingsTable)
    .where(eq(developerOsSettingsTable.key, "showcase_availability"))
    .limit(1);
  if (row) return row.valueJson as DeveloperOsAvailability;

  await db
    .insert(developerOsSettingsTable)
    .values({
      key: "showcase_availability",
      valueJson: defaultAvailability,
    })
    .onConflictDoNothing();
  return defaultAvailability;
}

export async function updateDeveloperOsAvailability(
  input: DeveloperOsAvailability,
): Promise<DeveloperOsAvailability> {
  const value: DeveloperOsAvailability = {
    isAvailable: input.isAvailable,
    freeSlots: Math.max(0, Math.min(100, Math.round(input.freeSlots))),
    nextWindowText: input.nextWindowText.trim().slice(0, 500),
  };
  await db
    .insert(developerOsSettingsTable)
    .values({ key: "showcase_availability", valueJson: value })
    .onConflictDoUpdate({
      target: developerOsSettingsTable.key,
      set: { valueJson: value, updatedAt: new Date() },
    });
  return value;
}

function numberValue(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function calculateDealSplit(amount: number): {
  prepayment: number;
  finalPayment: number;
} {
  const total = Math.round(amount * 100) / 100;
  if (total <= 25_000) {
    return { prepayment: 0, finalPayment: total };
  }
  const prepayment = Math.round(total * 0.3 * 100) / 100;
  return {
    prepayment,
    finalPayment: Math.round((total - prepayment) * 100) / 100,
  };
}

function nullableNumber(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function dateOnly(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  throw new DeveloperOsServiceError("Укажите корректную дату.", 400);
}

function mapProject(row: ProjectRow) {
  return {
    id: row.id,
    name: row.name,
    niche: row.niche,
    category: row.category as
      | "main_site"
      | "b2b_crm"
      | "knowledge_base"
      | "design_concept"
      | "pet_project",
    description: row.description,
    status: row.status as
      | "concept"
      | "live_demo"
      | "prod"
      | "production"
      | "mockup"
      | "in_progress"
      | "archive",
    stack: row.stack,
    isPublicOnPortfolio: row.isPublicOnPortfolio,
    spentHours: numberValue(row.spentHours),
    githubUrl: row.githubUrl,
    githubLastCommitAt: row.githubLastCommitAt?.toISOString() ?? null,
    replitUrl: row.replitUrl,
    liveUrl: row.liveUrl,
    adminUrl: row.adminUrl,
    hostingProvider: row.hostingProvider,
    hostingPaidUntil: row.hostingPaidUntil,
    domainPaidUntil: row.domainPaidUntil,
    sslExpiresAt: row.sslExpiresAt,
    supportPaidUntil: row.supportPaidUntil,
    lastHttpStatus: row.lastHttpStatus,
    lastResponseMs: row.lastResponseMs,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    lastDbStatus: row.lastDbStatus as
      | "healthy"
      | "degraded"
      | "down"
      | "unknown"
      | null,
    telemetryLastSeenAt: row.telemetryLastSeenAt?.toISOString() ?? null,
    hasTelemetryKey: Boolean(row.telemetryKey),
    aiSystemPrompt: row.aiSystemPrompt,
    hasVault: Boolean(row.vaultEncrypted),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapProjectTask(row: ProjectTaskRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    isDone: row.isDone,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapDoc(row: DocRow) {
  return {
    id: row.id,
    title: row.title,
    category: row.category as
      | "arch"
      | "architecture"
      | "tz"
      | "tz_spec"
      | "prompt_gemini"
      | "prompt_deepseek"
      | "prompt_alisa"
      | "checklist",
    tags: row.tags,
    contentMarkdown: row.contentMarkdown,
    projectId: row.projectId,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapChannel(row: ChannelRow) {
  return {
    id: row.id,
    name: row.name,
    type: row.type as
      | "messenger"
      | "classified"
      | "social"
      | "ads"
      | "analytics",
    profileUrl: row.profileUrl,
    loginPhoneOrEmail: row.loginPhoneOrEmail,
    adBalance: nullableNumber(row.adBalance),
    utmSource: row.utmSource,
    status: row.status as "active" | "paused" | "unconfigured",
    notes: row.notes,
    utmHistory: row.utmHistory.map((entry) => ({
      ...entry,
      createdAt: new Date(entry.createdAt).toISOString(),
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapDeal(row: DealRow) {
  return {
    id: row.id,
    clientName: row.clientName,
    companyName: row.companyName,
    companyInn: row.companyInn,
    phoneOrTg: row.phoneOrTg,
    tariff: row.tariff as
      | "landing_9k"
      | "company_16k"
      | "catalog_24k"
      | "portal_30k"
      | "crm_38k"
      | "custom",
    totalAmount: numberValue(row.totalAmount),
    prepayment30: numberValue(row.prepayment30),
    finalPayment70: numberValue(row.finalPayment70),
    stage: row.stage as
      | "lead"
      | "call"
      | "call_estimate"
      | "contract_30"
      | "in_work"
      | "done_70"
      | "acceptance_70"
      | "support"
      | "support_14d"
      | "closed_won"
      | "closed_lost",
    contactId: row.contactId,
    channelId: row.channelId,
    projectId: row.projectId,
    notes: row.notes,
    contractText: row.contractText,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapFinance(row: FinanceRow) {
  return {
    id: row.id,
    type: row.type as "income" | "expense",
    category: row.category as
      | "client_pay"
      | "hosting"
      | "domain"
      | "ai_api"
      | "ads"
      | "other",
    amount: numberValue(row.amount),
    clientType: row.clientType as "fiz_4" | "yur_6" | null,
    taxRate: numberValue(row.taxRate),
    taxAmount: numberValue(row.taxAmount),
    receiptIssued: row.receiptIssued,
    dealId: row.dealId,
    channelId: row.channelId,
    date: row.date,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapContent(row: ContentRow) {
  return {
    id: row.id,
    title: row.title,
    targetChannelId: row.targetChannelId,
    stage: row.stage as "idea" | "draft_ai" | "media_ready" | "published",
    postText: row.postText,
    publishDate: row.publishDate,
    projectId: row.projectId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureDeveloperOsSeed(): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(816432901)`);
    const [existing] = await tx
      .select({ id: developerOsProjectsTable.id })
      .from(developerOsProjectsTable)
      .limit(1);
    if (existing) return;

    const [mainSite] = await tx
      .insert(developerOsProjectsTable)
      .values({
        name: "developer-omsk.ru",
        niche: "Портфолио веб-разработчика",
        description: "Основной сайт портфолио и продуктовая витрина.",
        category: "main_site",
        status: "prod",
        liveUrl: "https://developer-omsk.ru",
        stack: [],
      })
      .returning();
    await tx.insert(developerOsProjectsTable).values([
      {
        name: "AutoCraft 55",
        niche: "Демо CRM",
        description: "Проект из стартового ТЗ; ссылки и стек можно заполнить.",
        status: "live_demo",
        stack: [],
      },
      {
        name: "DentalFlow",
        niche: "Демо CRM",
        description: "Проект из стартового ТЗ; ссылки и стек можно заполнить.",
        status: "live_demo",
        stack: [],
      },
    ]);
    await tx.insert(developerOsChannelsTable).values([
      {
        name: "Telegram",
        type: "messenger",
        utmSource: "telegram",
        status: "unconfigured",
      },
      {
        name: "Авито Омск",
        type: "classified",
        utmSource: "avito_omsk",
        status: "unconfigured",
      },
      {
        name: "2ГИС",
        type: "classified",
        utmSource: "2gis",
        status: "unconfigured",
      },
    ]);
    await tx.insert(developerOsDocsTable).values({
      title: "Чек-лист перед сдачей сайта",
      category: "checklist",
      tags: ["запуск", "приёмка"],
      projectId: mainSite.id,
      contentMarkdown: [
        "# Перед сдачей сайта",
        "",
        "- Проверить адаптивность на ширине 360 px.",
        "- Проверить HTTPS и срок действия SSL-сертификата.",
        "- Проверить title, description и Open Graph метатеги.",
        "- Проверить установку и работу Яндекс.Метрики.",
        "- Удалить тестовые заявки и демонстрационные пароли.",
        "- Проверить основные формы и ссылки.",
      ].join("\n"),
    });
  });
}

export async function listDeveloperOsProjects(input: {
  q?: string;
  status?: string;
  category?: string;
}) {
  await ensureDeveloperOsSeed();
  const filters = [];
  if (input.status) filters.push(eq(developerOsProjectsTable.status, input.status));
  if (input.category) {
    filters.push(eq(developerOsProjectsTable.category, input.category));
  }
  if (input.q) {
    const query = `%${input.q}%`;
    filters.push(
      or(
        ilike(developerOsProjectsTable.name, query),
        ilike(developerOsProjectsTable.niche, query),
        ilike(developerOsProjectsTable.description, query),
      ),
    );
  }
  const rows = await db
    .select()
    .from(developerOsProjectsTable)
    .where(and(...filters))
    .orderBy(desc(developerOsProjectsTable.updatedAt));
  return rows.map(mapProject);
}

export async function createDeveloperOsProject(
  input: Record<string, unknown>,
) {
  const [row] = await db
    .insert(developerOsProjectsTable)
    .values({
      name: String(input.name),
      niche: String(input.niche ?? ""),
      category: String(input.category ?? "pet_project"),
      description: (input.description as string | null | undefined) ?? null,
      status: String(input.status ?? "concept"),
      stack: (input.stack as string[] | undefined) ?? [],
      isPublicOnPortfolio: Boolean(input.isPublicOnPortfolio ?? false),
      spentHours: Number(input.spentHours ?? 0).toFixed(2),
      githubUrl: (input.githubUrl as string | null | undefined) ?? null,
      replitUrl: (input.replitUrl as string | null | undefined) ?? null,
      liveUrl: (input.liveUrl as string | null | undefined) ?? null,
      adminUrl: (input.adminUrl as string | null | undefined) ?? null,
      hostingProvider:
        (input.hostingProvider as string | null | undefined) ?? null,
      hostingPaidUntil: dateOnly(input.hostingPaidUntil) ?? null,
      domainPaidUntil: dateOnly(input.domainPaidUntil) ?? null,
      sslExpiresAt: dateOnly(input.sslExpiresAt) ?? null,
      supportPaidUntil: dateOnly(input.supportPaidUntil) ?? null,
      aiSystemPrompt: String(input.aiSystemPrompt ?? ""),
    })
    .returning();
  return mapProject(row);
}

export async function updateDeveloperOsProject(
  projectId: string,
  input: Record<string, unknown>,
) {
  const values: Partial<typeof developerOsProjectsTable.$inferInsert> = {};
  const fields = [
    "name",
    "niche",
    "category",
    "description",
    "status",
    "stack",
    "isPublicOnPortfolio",
    "spentHours",
    "githubUrl",
    "replitUrl",
    "liveUrl",
    "adminUrl",
    "hostingProvider",
    "hostingPaidUntil",
    "domainPaidUntil",
    "sslExpiresAt",
    "supportPaidUntil",
    "aiSystemPrompt",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] =
        field === "hostingPaidUntil" ||
        field === "domainPaidUntil" ||
        field === "sslExpiresAt" ||
        field === "supportPaidUntil"
          ? dateOnly(input[field])
          : field === "spentHours"
            ? Number(input[field]).toFixed(2)
          : input[field];
    }
  }
  if (!Object.keys(values).length) {
    const [row] = await db
      .select()
      .from(developerOsProjectsTable)
      .where(eq(developerOsProjectsTable.id, projectId))
      .limit(1);
    return row ? mapProject(row) : null;
  }
  const [row] = await db
    .update(developerOsProjectsTable)
    .set(values)
    .where(eq(developerOsProjectsTable.id, projectId))
    .returning();
  return row ? mapProject(row) : null;
}

export async function deleteDeveloperOsProject(
  projectId: string,
): Promise<boolean> {
  const [row] = await db
    .delete(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .returning({ id: developerOsProjectsTable.id });
  return Boolean(row);
}

export async function listDeveloperOsProjectTasks() {
  const rows = await db
    .select()
    .from(developerOsProjectTasksTable)
    .orderBy(
      asc(developerOsProjectTasksTable.dueDate),
      asc(developerOsProjectTasksTable.createdAt),
    );
  return rows.map(mapProjectTask);
}

export async function createDeveloperOsProjectTask(
  projectId: string,
  input: { title: string; dueDate?: unknown },
) {
  const [project] = await db
    .select({ id: developerOsProjectsTable.id })
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .limit(1);
  if (!project) return null;
  const [row] = await db
    .insert(developerOsProjectTasksTable)
    .values({
      projectId,
      title: input.title.trim(),
      dueDate: dateOnly(input.dueDate) ?? null,
    })
    .returning();
  return mapProjectTask(row);
}

export async function updateDeveloperOsProjectTask(
  taskId: string,
  input: { title?: string; isDone?: boolean; dueDate?: unknown },
) {
  const values: Partial<typeof developerOsProjectTasksTable.$inferInsert> = {};
  if (input.title !== undefined) values.title = input.title.trim();
  if (input.isDone !== undefined) values.isDone = input.isDone;
  if ("dueDate" in input) values.dueDate = dateOnly(input.dueDate) ?? null;
  if (!Object.keys(values).length) {
    const [row] = await db
      .select()
      .from(developerOsProjectTasksTable)
      .where(eq(developerOsProjectTasksTable.id, taskId))
      .limit(1);
    return row ? mapProjectTask(row) : null;
  }
  const [row] = await db
    .update(developerOsProjectTasksTable)
    .set(values)
    .where(eq(developerOsProjectTasksTable.id, taskId))
    .returning();
  return row ? mapProjectTask(row) : null;
}

export async function deleteDeveloperOsProjectTask(
  taskId: string,
): Promise<boolean> {
  const [row] = await db
    .delete(developerOsProjectTasksTable)
    .where(eq(developerOsProjectTasksTable.id, taskId))
    .returning({ id: developerOsProjectTasksTable.id });
  return Boolean(row);
}

export async function getDeveloperOsProjectVault(
  projectId: string,
) {
  const [row] = await db
    .select({
      encrypted: developerOsProjectsTable.vaultEncrypted,
    })
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .limit(1);
  if (!row) return null;
  if (!hasDeveloperOsEncryptionKey()) {
    throw new DeveloperOsServiceError(
      "Настройте ENCRYPTION_KEY перед открытием хранилища.",
      503,
    );
  }
  return row.encrypted
    ? decryptVault<ProjectVault>(row.encrypted)
    : structuredClone(emptyVault);
}

export async function searchDeveloperOsCredentials(query: string) {
  if (!hasDeveloperOsEncryptionKey()) {
    throw new DeveloperOsServiceError(
      "Настройте ENCRYPTION_KEY перед поиском по хранилищу.",
      503,
    );
  }
  const needle = query.trim().toLocaleLowerCase();
  if (needle.length < 2) return [];
  const rows = await db
    .select({
      id: developerOsProjectsTable.id,
      name: developerOsProjectsTable.name,
      encrypted: developerOsProjectsTable.vaultEncrypted,
    })
    .from(developerOsProjectsTable)
    .where(sql`${developerOsProjectsTable.vaultEncrypted} IS NOT NULL`)
    .orderBy(asc(developerOsProjectsTable.name));
  const matches: Array<{
    projectId: string;
    projectName: string;
    role: string;
    username: string;
    password: string;
  }> = [];
  for (const row of rows) {
    if (!row.encrypted) continue;
    const vault = decryptVault<ProjectVault>(row.encrypted);
    for (const credential of vault.demoCredentials ?? []) {
      const haystack =
        `${credential.role}\n${credential.username}\n${credential.password}`.toLocaleLowerCase();
      if (!haystack.includes(needle)) continue;
      matches.push({
        projectId: row.id,
        projectName: row.name,
        role: credential.role,
        username: credential.username,
        password: credential.password,
      });
      if (matches.length >= 20) return matches;
    }
  }
  return matches;
}

export async function updateDeveloperOsProjectVault(
  projectId: string,
  input: ProjectVault,
): Promise<{ hasVault: boolean; updatedAt: string } | null> {
  const encrypted = encryptVault(input);
  const updatedAt = new Date();
  const [row] = await db
    .update(developerOsProjectsTable)
    .set({ vaultEncrypted: encrypted, vaultUpdatedAt: updatedAt })
    .where(eq(developerOsProjectsTable.id, projectId))
    .returning({ id: developerOsProjectsTable.id });
  return row ? { hasVault: true, updatedAt: updatedAt.toISOString() } : null;
}

export async function syncDeveloperOsGithub() {
  const allRepos: Array<{
    name?: unknown;
    full_name?: unknown;
    html_url?: unknown;
    description?: unknown;
    language?: unknown;
    pushed_at?: unknown;
    archived?: unknown;
  }> = [];
  for (let page = 1; page <= 3; page += 1) {
    const response = await fetch(
      `https://api.github.com/users/vc1797309-png/repos?per_page=100&sort=updated&page=${page}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "BV-OS",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new DeveloperOsServiceError(
        response.status === 403 || response.status === 429
          ? "GitHub ограничил частоту запросов. Попробуйте синхронизацию позже."
          : "GitHub API временно недоступен.",
        502,
      );
    }
    const result = (await response.json()) as typeof allRepos;
    allRepos.push(...result);
    if (result.length < 100) break;
  }

  const repos = allRepos.flatMap((repo) => {
    if (
      typeof repo.name !== "string" ||
      typeof repo.html_url !== "string" ||
      typeof repo.full_name !== "string"
    ) {
      return [];
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(repo.html_url);
    } catch {
      return [];
    }
    if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "github.com") {
      return [];
    }
    return [
      {
        name: repo.name.slice(0, 160),
        url: parsedUrl.toString(),
        description:
          typeof repo.description === "string"
            ? repo.description.slice(0, 2000)
            : null,
        language:
          typeof repo.language === "string" ? repo.language.slice(0, 80) : null,
        lastCommitAt:
          typeof repo.pushed_at === "string" &&
          Number.isFinite(Date.parse(repo.pushed_at))
            ? new Date(repo.pushed_at)
            : null,
        archived: repo.archived === true,
      },
    ];
  });

  const existingRows = repos.length
    ? await db
        .select({
          id: developerOsProjectsTable.id,
          githubUrl: developerOsProjectsTable.githubUrl,
        })
        .from(developerOsProjectsTable)
        .where(
          inArray(
            developerOsProjectsTable.githubUrl,
            repos.map((repo) => repo.url),
          ),
        )
    : [];
  const existingUrls = new Set(
    existingRows.map((row) => row.githubUrl).filter(Boolean),
  );
  const imported = repos.filter((repo) => !existingUrls.has(repo.url)).length;
  const updated = repos.filter((repo) => existingUrls.has(repo.url)).length;

  for (const repo of repos) {
    await db
      .insert(developerOsProjectsTable)
      .values({
        name: repo.name,
        niche: repo.language ?? "",
        description: repo.description,
        status: repo.archived ? "archive" : "concept",
        stack: repo.language ? [repo.language] : [],
        githubUrl: repo.url,
        githubLastCommitAt: repo.lastCommitAt,
      })
      .onConflictDoUpdate({
        target: developerOsProjectsTable.githubUrl,
        set: {
          name: repo.name,
          description: repo.description,
          stack: repo.language ? [repo.language] : [],
          githubLastCommitAt: repo.lastCommitAt,
          updatedAt: new Date(),
        },
      });
  }
  return {
    imported,
    updated,
    unchanged: 0,
    projects: await listDeveloperOsProjects({}),
  };
}

export async function listDeveloperOsDocs(input: {
  q?: string;
  category?: string;
  projectId?: string;
}) {
  await ensureDeveloperOsSeed();
  const filters = [];
  if (input.category) {
    filters.push(eq(developerOsDocsTable.category, input.category));
  }
  if (input.projectId) {
    filters.push(eq(developerOsDocsTable.projectId, input.projectId));
  }
  if (input.q) {
    const query = `%${input.q}%`;
    filters.push(
      or(
        ilike(developerOsDocsTable.title, query),
        ilike(developerOsDocsTable.contentMarkdown, query),
      ),
    );
  }
  const rows = await db
    .select()
    .from(developerOsDocsTable)
    .where(and(...filters))
    .orderBy(desc(developerOsDocsTable.updatedAt));
  return rows.map(mapDoc);
}

export async function createDeveloperOsDoc(
  input: Record<string, unknown>,
) {
  const [row] = await db
    .insert(developerOsDocsTable)
    .values({
      title: String(input.title),
      category: String(input.category),
      tags: (input.tags as string[] | undefined) ?? [],
      contentMarkdown: String(input.contentMarkdown ?? ""),
      projectId: (input.projectId as string | null | undefined) ?? null,
    })
    .returning();
  return mapDoc(row);
}

export async function updateDeveloperOsDoc(
  docId: string,
  input: Record<string, unknown>,
) {
  const values: Partial<typeof developerOsDocsTable.$inferInsert> = {};
  const fields = [
    "title",
    "category",
    "tags",
    "contentMarkdown",
    "projectId",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] = input[field];
    }
  }
  const [row] =
    Object.keys(values).length > 0
      ? await db
          .update(developerOsDocsTable)
          .set(values)
          .where(eq(developerOsDocsTable.id, docId))
          .returning()
      : await db
          .select()
          .from(developerOsDocsTable)
          .where(eq(developerOsDocsTable.id, docId))
          .limit(1);
  return row ? mapDoc(row) : null;
}

export async function deleteDeveloperOsDoc(docId: string): Promise<boolean> {
  const [row] = await db
    .delete(developerOsDocsTable)
    .where(eq(developerOsDocsTable.id, docId))
    .returning({ id: developerOsDocsTable.id });
  return Boolean(row);
}

export async function listDeveloperOsChannels() {
  await ensureDeveloperOsSeed();
  const rows = await db
    .select()
    .from(developerOsChannelsTable)
    .orderBy(developerOsChannelsTable.name);
  return rows.map(mapChannel);
}

export async function createDeveloperOsChannel(
  input: Record<string, unknown>,
) {
  const name = String(input.name);
  const [row] = await db
    .insert(developerOsChannelsTable)
    .values({
      name,
      type: String(input.type),
      profileUrl: (input.profileUrl as string | null | undefined) ?? null,
      loginPhoneOrEmail:
        (input.loginPhoneOrEmail as string | null | undefined) ?? null,
      adBalance:
        input.adBalance == null ? null : String(input.adBalance as number),
      utmSource: String(input.utmSource ?? name.toLowerCase().replace(/\s+/g, "_")),
      status: String(input.status ?? "unconfigured"),
      notes: String(input.notes ?? ""),
    })
    .returning();
  return mapChannel(row);
}

export async function updateDeveloperOsChannel(
  channelId: string,
  input: Record<string, unknown>,
) {
  const values: Partial<typeof developerOsChannelsTable.$inferInsert> = {};
  const fields = [
    "name",
    "type",
    "profileUrl",
    "loginPhoneOrEmail",
    "utmSource",
    "status",
    "notes",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] = input[field];
    }
  }
  if ("adBalance" in input) {
    values.adBalance =
      input.adBalance == null ? null : String(input.adBalance as number);
  }
  const [row] =
    Object.keys(values).length > 0
      ? await db
          .update(developerOsChannelsTable)
          .set(values)
          .where(eq(developerOsChannelsTable.id, channelId))
          .returning()
      : await db
          .select()
          .from(developerOsChannelsTable)
          .where(eq(developerOsChannelsTable.id, channelId))
          .limit(1);
  return row ? mapChannel(row) : null;
}

export async function deleteDeveloperOsChannel(
  channelId: string,
): Promise<boolean> {
  const [row] = await db
    .delete(developerOsChannelsTable)
    .where(eq(developerOsChannelsTable.id, channelId))
    .returning({ id: developerOsChannelsTable.id });
  return Boolean(row);
}

export async function createDeveloperOsUtmLink(
  channelId: string,
  input: {
    targetUrl: string;
    campaign: string;
    medium?: string;
    content?: string;
    term?: string;
  },
) {
  const [channel] = await db
    .select()
    .from(developerOsChannelsTable)
    .where(eq(developerOsChannelsTable.id, channelId))
    .limit(1);
  if (!channel) return null;
  let target: URL;
  try {
    target = new URL(input.targetUrl);
  } catch {
    throw new DeveloperOsServiceError("Укажите корректный URL страницы.", 400);
  }
  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    !target.hostname.includes(".")
  ) {
    throw new DeveloperOsServiceError(
      "UTM-ссылка должна вести на публичную HTTPS-страницу.",
      400,
    );
  }
  const url = new URL(target);
  url.searchParams.set("utm_source", channel.utmSource || "unknown");
  url.searchParams.set("utm_medium", input.medium || channel.type);
  url.searchParams.set("utm_campaign", input.campaign.trim());
  if (input.content?.trim()) {
    url.searchParams.set("utm_content", input.content.trim());
  }
  if (input.term?.trim()) url.searchParams.set("utm_term", input.term.trim());
  const entry: DeveloperOsUtmEntry = {
    id: randomUUID(),
    targetUrl: target.toString(),
    url: url.toString(),
    campaign: input.campaign.trim(),
    createdAt: new Date().toISOString(),
  };
  const history = [entry, ...channel.utmHistory].slice(0, 100);
  await db
    .update(developerOsChannelsTable)
    .set({ utmHistory: history, updatedAt: new Date() })
    .where(eq(developerOsChannelsTable.id, channelId));
  return {
    id: entry.id,
    targetUrl: entry.targetUrl,
    url: entry.url,
    campaign: entry.campaign,
    createdAt: entry.createdAt,
  };
}

export async function listDeveloperOsDeals(
  stage?: string,
) {
  await ensureDeveloperOsSeed();
  const rows = await db
    .select()
    .from(developerOsDealsTable)
    .where(stage ? eq(developerOsDealsTable.stage, stage) : undefined)
    .orderBy(desc(developerOsDealsTable.updatedAt));
  return rows.map(mapDeal);
}

export async function createDeveloperOsWebhookLead(input: {
  name: string;
  phone: string;
  messenger?: string;
  message?: string;
  utm_source?: string;
}) {
  await ensureDeveloperOsSeed();
  const source = input.utm_source?.trim();
  const [channel] = source
    ? await db
        .select({ id: developerOsChannelsTable.id })
        .from(developerOsChannelsTable)
        .where(sql`lower(${developerOsChannelsTable.utmSource}) = lower(${source})`)
        .limit(1)
    : [];
  const notes = [
    input.messenger?.trim() ? `Мессенджер: ${input.messenger.trim()}` : "",
    source ? `UTM source: ${source}` : "",
    input.message?.trim() ? `Сообщение: ${input.message.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return createDeveloperOsDeal({
    clientName: input.name.trim(),
    phoneOrTg: input.phone.trim(),
    tariff: "custom",
    totalAmount: 0,
    stage: "lead",
    channelId: channel?.id ?? null,
    notes,
  });
}

type DeveloperOsWebsiteLeadInput = {
  clientName: string;
  contact: string;
  preferredMessenger?: string;
  message?: string;
  sourceSection?: string;
  selectedProjectName?: string;
  viewedDemos?: string[];
  calculatorData?: {
    projectType?: string;
    modules?: string[];
    materialsOption?: string;
    estimatedPrice?: number;
    estimatedDays?: number;
  };
  utm?: { source?: string; medium?: string; campaign?: string };
  pageUrl?: string;
};

function websiteLeadTariff(input: DeveloperOsWebsiteLeadInput): string {
  const projectType = input.calculatorData?.projectType?.toLowerCase() ?? "";
  if (projectType.includes("crm")) return "crm_38k";
  if (projectType.includes("portal")) return "portal_30k";
  if (projectType.includes("catalog") || projectType.includes("каталог")) {
    return "catalog_24k";
  }
  if (projectType.includes("company") || projectType.includes("корп")) {
    return "company_16k";
  }
  if (projectType.includes("landing") || projectType.includes("ленд")) {
    return "landing_9k";
  }
  const estimatedPrice = Number(input.calculatorData?.estimatedPrice);
  if (estimatedPrice >= 38_000) return "crm_38k";
  if (estimatedPrice >= 30_000) return "portal_30k";
  if (estimatedPrice >= 24_000) return "catalog_24k";
  if (estimatedPrice >= 16_000) return "company_16k";
  return "landing_9k";
}

export async function createDeveloperOsWebsiteLead(
  input: DeveloperOsWebsiteLeadInput,
) {
  await ensureDeveloperOsSeed();
  const calculator = input.calculatorData ?? {};
  const estimatedPrice = Number(calculator.estimatedPrice);
  const totalAmount =
    Number.isFinite(estimatedPrice) && estimatedPrice > 0
      ? Math.min(1_000_000_000, Math.round(estimatedPrice * 100) / 100)
      : 9_000;
  const split = calculateDealSplit(totalAmount);
  const source =
    input.utm?.source?.trim() || input.preferredMessenger?.trim() || "";

  let channelId: string | null = null;
  if (source) {
    const [channel] = await db
      .select({ id: developerOsChannelsTable.id })
      .from(developerOsChannelsTable)
      .where(
        or(
          ilike(developerOsChannelsTable.utmSource, source),
          ilike(developerOsChannelsTable.name, `%${source}%`),
        ),
      )
      .limit(1);
    channelId = channel?.id ?? null;
  }

  let projectId: string | null = null;
  if (input.selectedProjectName?.trim()) {
    const [project] = await db
      .select({ id: developerOsProjectsTable.id })
      .from(developerOsProjectsTable)
      .where(and(
        eq(developerOsProjectsTable.isPublicOnPortfolio, true),
        ilike(developerOsProjectsTable.name, input.selectedProjectName.trim()),
      ))
      .limit(1);
    projectId = project?.id ?? null;
  }

  const modules = calculator.modules ?? [];
  const viewedDemos = (input.viewedDemos ?? [])
    .map((demo) => demo.trim())
    .filter(Boolean)
    .slice(0, 20);
  const noteDetails = [
    "Источник: сайт developer-omsk.ru",
    input.sourceSection ? `Блок сайта: ${input.sourceSection}` : "",
    input.pageUrl ? `Страница: ${input.pageUrl}` : "",
    `Способ связи: ${input.preferredMessenger?.trim() || "не указан"}`,
    `Тип проекта: ${calculator.projectType?.trim() || "не указан"}`,
    `Модули: ${modules.length ? modules.join(", ") : "нет"}`,
    `Материалы: ${calculator.materialsOption?.trim() || "не выбраны"}`,
    viewedDemos.length
      ? `Просмотренные демо: ${viewedDemos.join(", ")}`
      : "",
    `Смета: ${totalAmount.toFixed(2)} ₽`,
    `Аванс 30 / финал 70: ${split.prepayment.toFixed(2)} / ${split.finalPayment.toFixed(2)} ₽`,
    `Срок: ${Number(calculator.estimatedDays) || "не указан"}`,
    input.utm?.source ? `UTM source: ${input.utm.source}` : "",
    input.utm?.medium ? `UTM medium: ${input.utm.medium}` : "",
    input.utm?.campaign ? `UTM campaign: ${input.utm.campaign}` : "",
    input.message?.trim() ? `Сообщение: ${input.message.trim()}` : "",
  ].filter(Boolean);
  const contact = await upsertDeveloperOsContact(
    contactDetailsFromLead({
      clientName: input.clientName,
      contact: input.contact,
      preferredMessenger: input.preferredMessenger,
      source: "developer-omsk.ru",
      sourceUrl: input.pageUrl,
      utm: input.utm,
    }),
  );
  let deal: ReturnType<typeof mapDeal> | null = null;
  let leadCode: string | null = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = generateDeveloperOsLeadCode();
    try {
      deal = await createDeveloperOsDeal({
        clientName: input.clientName.trim(),
        phoneOrTg: input.contact.trim(),
        tariff: websiteLeadTariff(input),
        totalAmount,
        stage: "lead",
        channelId,
        projectId,
        contactId: contact.id,
        leadCode: candidate,
        notes: [`Номер заявки: ${candidate}`, ...noteDetails].join("\n"),
      });
      leadCode = candidate;
      break;
    } catch (error) {
      if (!(error instanceof DeveloperOsLeadCodeCollisionError)) throw error;
    }
  }
  if (!deal || !leadCode) {
    throw new DeveloperOsServiceError(
      "Не удалось создать уникальный номер заявки.",
      503,
    );
  }
  const leadNumber = leadCode;
  const telegramText = [
    `Новая заявка #${leadNumber}`,
    "",
    `Имя: ${input.clientName.trim()}`,
    `Контакт: ${input.contact.trim()}`,
    `Способ связи: ${input.preferredMessenger?.trim() || "не указан"}`,
    `Источник: ${input.utm?.source?.trim() || "без UTM"} / ${input.sourceSection?.trim() || "сайт"}`,
    `Проект: ${input.selectedProjectName?.trim() || "не выбран"}`,
    viewedDemos.length
      ? `Просмотренные демо: ${viewedDemos.join(", ")}`
      : "",
    `Тип проекта: ${calculator.projectType?.trim() || "не указан"}`,
    `Модули: ${modules.length ? modules.join(", ") : "нет"}`,
    `Материалы: ${calculator.materialsOption?.trim() || "не выбраны"}`,
    `Смета: ${totalAmount.toFixed(2)} ₽`,
    `Расчёт 30/70: аванс ${split.prepayment.toFixed(2)} ₽ / финал ${split.finalPayment.toFixed(2)} ₽`,
    `Срок: ${Number(calculator.estimatedDays) || "не указан"} дней`,
    input.pageUrl ? `Страница: ${input.pageUrl}` : "",
    input.message?.trim() ? `Сообщение:\n${input.message.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  await sendDeveloperOsTelegramMessage(telegramText, {
    inline_keyboard: [
      [
        {
          text: "Взять в работу",
          callback_data: `deal_stage:${deal.id}:call_estimate`,
        },
        {
          text: "Аванс 30%",
          callback_data: `deal_stage:${deal.id}:contract_30`,
        },
      ],
      [
        {
          text: "В разработку",
          callback_data: `deal_stage:${deal.id}:in_work`,
        },
        {
          text: "Отказ",
          callback_data: `deal_stage:${deal.id}:closed_lost`,
        },
      ],
    ],
  });
  return { deal, leadNumber, leadCode };
}

const publicLeadStages: Record<
  string,
  { stage: string; stageLabel: string }
> = {
  lead: {
    stage: "received",
    stageLabel: "1. Заявка принята в работу",
  },
  call: {
    stage: "received",
    stageLabel: "1. Заявка принята в работу",
  },
  call_estimate: {
    stage: "engineering_review",
    stageLabel: "2. Идёт инженерный разбор",
  },
  contract_30: {
    stage: "proposal_ready",
    stageLabel: "3. Коммерческое предложение и прототип готовы",
  },
  in_work: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
  done_70: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
  acceptance_70: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
  support: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
  support_14d: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
  closed_won: {
    stage: "in_development",
    stageLabel: "4. Проект в разработке",
  },
};

export async function getDeveloperOsPublicLeadStatus(rawCode: string) {
  const code = rawCode.trim().replace(/^#/, "").toUpperCase();
  if (!/^OMSK-[A-Z0-9]{4}$/.test(code)) return null;

  const [deal] = await db
    .select({
      code: developerOsDealsTable.leadCode,
      stage: developerOsDealsTable.stage,
      updatedAt: developerOsDealsTable.updatedAt,
    })
    .from(developerOsDealsTable)
    .where(eq(developerOsDealsTable.leadCode, code))
    .limit(1);

  if (!deal?.code) return null;
  const publicStage = publicLeadStages[deal.stage];
  if (!publicStage) return null;

  return {
    code: deal.code,
    ...publicStage,
    updatedAt: deal.updatedAt.toISOString(),
  };
}

export async function backfillDeveloperOsLegacyLeadCodes(): Promise<void> {
  await db.execute(sql`
    WITH extracted AS (
      SELECT
        id,
        upper(
          (regexp_match(
            notes,
            '(?im)^[[:blank:]]*Номер заявки:[[:blank:]]*(OMSK-[A-Z0-9]{4})[[:blank:]]*$'
          ))[1]
        ) AS code
      FROM developer_os_deals
      WHERE lead_code IS NULL
    ),
    unique_codes AS (
      SELECT code
      FROM extracted
      WHERE code IS NOT NULL
      GROUP BY code
      HAVING count(*) = 1
    )
    UPDATE developer_os_deals AS deals
    SET lead_code = extracted.code
    FROM extracted
    INNER JOIN unique_codes ON unique_codes.code = extracted.code
    WHERE deals.id = extracted.id
      AND deals.lead_code IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM developer_os_deals AS existing
        WHERE existing.lead_code = extracted.code
      )
  `);
}

export async function getDeveloperOsPublicShowcase() {
  await ensureDeveloperOsSeed();
  const [configuredAvailability, activeDeals, projects] = await Promise.all([
    getDeveloperOsAvailability(),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(developerOsDealsTable)
      .where(eq(developerOsDealsTable.stage, "in_work")),
    db
      .select({
        id: developerOsProjectsTable.id,
        name: developerOsProjectsTable.name,
        niche: developerOsProjectsTable.niche,
        category: developerOsProjectsTable.category,
        status: developerOsProjectsTable.status,
        stack: developerOsProjectsTable.stack,
        liveUrl: developerOsProjectsTable.liveUrl,
        lastHttpStatus: developerOsProjectsTable.lastHttpStatus,
        lastCheckedAt: developerOsProjectsTable.lastCheckedAt,
      })
      .from(developerOsProjectsTable)
      .where(
        and(
          eq(developerOsProjectsTable.isPublicOnPortfolio, true),
          sql`${developerOsProjectsTable.liveUrl} IS NOT NULL`,
        ),
      )
      .orderBy(desc(developerOsProjectsTable.updatedAt)),
  ]);
  const freeSlots = Math.max(
    0,
    configuredAvailability.freeSlots - Number(activeDeals[0]?.count ?? 0),
  );
  const availability = {
    ...configuredAvailability,
    freeSlots,
    isAvailable: configuredAvailability.isAvailable && freeSlots > 0,
  };
  const publicProjects = projects.flatMap((project) => {
    if (!project.liveUrl) return [];
    try {
      const url = new URL(project.liveUrl);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      ) {
        return [];
      }
      const checkedAt = project.lastCheckedAt;
      const fresh =
        checkedAt != null &&
        Date.now() - checkedAt.getTime() <= 24 * 60 * 60 * 1000;
      const demoAvailable =
        fresh &&
        project.lastHttpStatus !== null &&
        project.lastHttpStatus >= 200 &&
        project.lastHttpStatus < 400;
      return [{
        ...project,
        liveUrl: url.toString(),
        lastCheckedAt: checkedAt?.toISOString() ?? null,
        demoAvailable,
      }];
    } catch {
      return [];
    }
  });
  return { availability, projects: publicProjects };
}

export async function getDeveloperOsWebsiteIntegrationStatus() {
  await ensureDeveloperOsSeed();
  const [availability, deals] = await Promise.all([
    getDeveloperOsAvailability(),
    db
      .select({ notes: developerOsDealsTable.notes })
      .from(developerOsDealsTable),
  ]);
  return {
    webhookConfigured: Boolean(
      process.env.WEBHOOK_SECRET && process.env.WEBHOOK_SECRET.length >= 16,
    ),
    telegramConfigured: Boolean(
      process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID,
    ),
    acceptedLeads: deals.filter((deal) =>
      deal.notes.includes("Источник: сайт developer-omsk.ru"),
    ).length,
    availability,
  };
}

export async function createDeveloperOsWebsiteTestLead() {
  return createDeveloperOsWebsiteLead({
    clientName: "Тестовая заявка",
    contact: "@test_lead",
    preferredMessenger: "Telegram",
    message: "Проверка интеграции сайта с BV OS.",
    sourceSection: "Тестовый лид",
    selectedProjectName: "developer-omsk.ru",
    calculatorData: {
      projectType: "landing",
      modules: ["Адаптивная вёрстка", "Форма заявки"],
      materialsOption: "Исполнитель предоставляет базовые материалы",
      estimatedPrice: 9_000,
      estimatedDays: 7,
    },
    utm: { source: "telegram", medium: "test", campaign: "developer_os_test" },
    pageUrl: "https://developer-omsk.ru/#test",
  });
}

export async function createDeveloperOsDeal(
  input: Record<string, unknown>,
) {
  const tariff = String(input.tariff);
  const defaultPrice = tariffPrices[tariff] ?? 0;
  const totalAmount = Number(input.totalAmount ?? defaultPrice);
  const split = calculateDealSplit(totalAmount);
  const phoneOrTg = (input.phoneOrTg as string | null | undefined) ?? null;
  let contactId = (input.contactId as string | null | undefined) ?? null;
  if (!contactId && phoneOrTg?.trim()) {
    const contact = await upsertDeveloperOsContact({
      ...contactDetailsFromLead({
        clientName: String(input.clientName),
        contact: phoneOrTg,
        source: "CRM",
      }),
      companyName: (input.companyName as string | null | undefined) ?? null,
      inn: (input.companyInn as string | null | undefined) ?? null,
    });
    contactId = contact.id;
  }
  const leadCode =
    typeof input.leadCode === "string" ? input.leadCode : null;
  const insert = db
    .insert(developerOsDealsTable)
    .values({
      leadCode,
      clientName: String(input.clientName),
      companyName: (input.companyName as string | null | undefined) ?? null,
      companyInn: (input.companyInn as string | null | undefined) ?? null,
      phoneOrTg,
      tariff,
      totalAmount: totalAmount.toFixed(2),
      prepayment30: split.prepayment.toFixed(2),
      finalPayment70: split.finalPayment.toFixed(2),
      stage: String(input.stage ?? "lead"),
      contactId,
      channelId: (input.channelId as string | null | undefined) ?? null,
      projectId: (input.projectId as string | null | undefined) ?? null,
      notes: String(input.notes ?? ""),
      contractText: String(input.contractText ?? ""),
    });
  const [row] = leadCode
    ? await insert
        .onConflictDoNothing({ target: developerOsDealsTable.leadCode })
        .returning()
    : await insert.returning();
  if (!row && leadCode) throw new DeveloperOsLeadCodeCollisionError();
  if (!row) {
    throw new DeveloperOsServiceError("Не удалось создать сделку.", 500);
  }
  if (["done_70", "acceptance_70", "support", "support_14d", "closed_won"].includes(row.stage)) {
    await createDeveloperOsFollowupForDeal(row.id);
  }
  return mapDeal(row);
}

export async function updateDeveloperOsDeal(
  dealId: string,
  input: Record<string, unknown>,
) {
  const values: Partial<typeof developerOsDealsTable.$inferInsert> = {};
  const fields = [
    "clientName",
    "companyName",
    "companyInn",
    "phoneOrTg",
    "tariff",
    "stage",
    "contactId",
    "channelId",
    "projectId",
    "notes",
    "contractText",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] = input[field];
    }
  }
  if ("totalAmount" in input) {
    const split = calculateDealSplit(Number(input.totalAmount));
    values.totalAmount = Number(input.totalAmount).toFixed(2);
    values.prepayment30 = split.prepayment.toFixed(2);
    values.finalPayment70 = split.finalPayment.toFixed(2);
  }
  const [row] =
    Object.keys(values).length > 0
      ? await db
          .update(developerOsDealsTable)
          .set(values)
          .where(eq(developerOsDealsTable.id, dealId))
          .returning()
      : await db
          .select()
          .from(developerOsDealsTable)
          .where(eq(developerOsDealsTable.id, dealId))
          .limit(1);
  if (
    row &&
    typeof input.stage === "string" &&
    ["done_70", "acceptance_70", "support", "support_14d", "closed_won"].includes(
      input.stage,
    )
  ) {
    await createDeveloperOsFollowupForDeal(dealId);
  }
  return row ? mapDeal(row) : null;
}

export async function deleteDeveloperOsDeal(dealId: string): Promise<boolean> {
  const [proposal] = await db
    .select({ id: commercialProposalsTable.id })
    .from(commercialProposalsTable)
    .where(eq(commercialProposalsTable.dealId, dealId))
    .limit(1);
  if (proposal) {
    throw new DeveloperOsServiceError(
      "Нельзя удалить сделку, к которой привязано коммерческое предложение.",
      409,
    );
  }
  const [row] = await db
    .delete(developerOsDealsTable)
    .where(eq(developerOsDealsTable.id, dealId))
    .returning({ id: developerOsDealsTable.id });
  return Boolean(row);
}

function calculateNpd(
  type: string,
  clientType: string | null,
  amount: number,
): { clientType: string | null; taxRate: string; taxAmount: string } {
  if (type !== "income") {
    return { clientType: null, taxRate: "0", taxAmount: "0" };
  }
  if (clientType !== "fiz_4" && clientType !== "yur_6") {
    throw new DeveloperOsServiceError(
      "Для дохода укажите тип плательщика: физлицо или ИП/юрлицо.",
      400,
    );
  }
  const rate = clientType === "fiz_4" ? 4 : 6;
  const tax = Math.round(amount * (rate / 100) * 100) / 100;
  return {
    clientType,
    taxRate: String(rate),
    taxAmount: tax.toFixed(2),
  };
}

export async function listDeveloperOsFinance() {
  await ensureDeveloperOsSeed();
  const rows = await db
    .select()
    .from(developerOsFinanceTable)
    .orderBy(desc(developerOsFinanceTable.date), desc(developerOsFinanceTable.createdAt));
  return rows.map(mapFinance);
}

export async function createDeveloperOsFinanceRecord(
  input: Record<string, unknown>,
) {
  const type = String(input.type);
  const amount = Number(input.amount);
  const tax = calculateNpd(
    type,
    (input.clientType as string | null | undefined) ?? null,
    amount,
  );
  const [row] = await db
    .insert(developerOsFinanceTable)
    .values({
      type,
      category: String(input.category),
      amount: amount.toFixed(2),
      clientType: tax.clientType,
      taxRate: tax.taxRate,
      taxAmount: tax.taxAmount,
      receiptIssued: type === "income" ? input.receiptIssued === true : false,
      dealId: (input.dealId as string | null | undefined) ?? null,
      channelId: (input.channelId as string | null | undefined) ?? null,
      date: dateOnly(input.date) ?? "",
      description: String(input.description ?? ""),
    })
    .returning();
  return mapFinance(row);
}

export async function updateDeveloperOsFinanceRecord(
  recordId: string,
  input: Record<string, unknown>,
) {
  const [existing] = await db
    .select()
    .from(developerOsFinanceTable)
    .where(eq(developerOsFinanceTable.id, recordId))
    .limit(1);
  if (!existing) return null;
  const type = String(input.type ?? existing.type);
  const amount = Number(input.amount ?? existing.amount);
  const clientType =
    "clientType" in input
      ? (input.clientType as string | null)
      : existing.clientType;
  const tax = calculateNpd(type, clientType, amount);
  const values: Partial<typeof developerOsFinanceTable.$inferInsert> = {
    type,
    amount: amount.toFixed(2),
    clientType: tax.clientType,
    taxRate: tax.taxRate,
    taxAmount: tax.taxAmount,
  };
  const fields = [
    "category",
    "receiptIssued",
    "dealId",
    "channelId",
    "date",
    "description",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] =
        field === "date" ? dateOnly(input[field]) : input[field];
    }
  }
  if (type !== "income") values.receiptIssued = false;
  const [row] = await db
    .update(developerOsFinanceTable)
    .set(values)
    .where(eq(developerOsFinanceTable.id, recordId))
    .returning();
  return row ? mapFinance(row) : null;
}

export async function deleteDeveloperOsFinanceRecord(
  recordId: string,
): Promise<boolean> {
  const [row] = await db
    .delete(developerOsFinanceTable)
    .where(eq(developerOsFinanceTable.id, recordId))
    .returning({ id: developerOsFinanceTable.id });
  return Boolean(row);
}

export async function listDeveloperOsContent() {
  await ensureDeveloperOsSeed();
  const rows = await db
    .select()
    .from(developerOsContentTable)
    .orderBy(
      sql`${developerOsContentTable.publishDate} NULLS LAST`,
      desc(developerOsContentTable.updatedAt),
    );
  return rows.map(mapContent);
}

export async function createDeveloperOsContent(
  input: Record<string, unknown>,
) {
  const [row] = await db
    .insert(developerOsContentTable)
    .values({
      title: String(input.title),
      targetChannelId:
        (input.targetChannelId as string | null | undefined) ?? null,
      stage: String(input.stage ?? "idea"),
      postText: String(input.postText ?? ""),
      publishDate: dateOnly(input.publishDate) ?? null,
      projectId: (input.projectId as string | null | undefined) ?? null,
    })
    .returning();
  return mapContent(row);
}

export async function updateDeveloperOsContent(
  postId: string,
  input: Record<string, unknown>,
) {
  const values: Partial<typeof developerOsContentTable.$inferInsert> = {};
  const fields = [
    "title",
    "targetChannelId",
    "stage",
    "postText",
    "publishDate",
    "projectId",
  ] as const;
  for (const field of fields) {
    if (field in input) {
      (values as Record<string, unknown>)[field] =
        field === "publishDate" ? dateOnly(input[field]) : input[field];
    }
  }
  const [row] =
    Object.keys(values).length > 0
      ? await db
          .update(developerOsContentTable)
          .set(values)
          .where(eq(developerOsContentTable.id, postId))
          .returning()
      : await db
          .select()
          .from(developerOsContentTable)
          .where(eq(developerOsContentTable.id, postId))
          .limit(1);
  return row ? mapContent(row) : null;
}

export async function deleteDeveloperOsContent(
  postId: string,
): Promise<boolean> {
  const [row] = await db
    .delete(developerOsContentTable)
    .where(eq(developerOsContentTable.id, postId))
    .returning({ id: developerOsContentTable.id });
  return Boolean(row);
}

function omskDateParts(now: Date): {
  today: string;
  monthStart: string;
  sevenDaysAhead: string;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Omsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const today = `${year}-${month}-${day}`;
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  return {
    today,
    monthStart: `${year}-${month}-01`,
    sevenDaysAhead: next.toISOString().slice(0, 10),
  };
}

function dateDifferenceDays(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

export async function getDeveloperOsDashboard() {
  await ensureDeveloperOsSeed();
  const dates = omskDateParts(new Date());
  const [projectCount] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(developerOsProjectsTable)
      .where(
        inArray(developerOsProjectsTable.status, [
          "concept",
          "live_demo",
          "prod",
          "production",
          "mockup",
          "in_progress",
        ]),
      );
  const [income] = await db
    .select({ value: sql<string>`coalesce(sum(${developerOsFinanceTable.amount}), 0)` })
    .from(developerOsFinanceTable)
    .where(
      and(
        eq(developerOsFinanceTable.type, "income"),
        gte(developerOsFinanceTable.date, dates.monthStart),
        lte(developerOsFinanceTable.date, dates.today),
      ),
    );
  const [tax] = await db
    .select({ value: sql<string>`coalesce(sum(${developerOsFinanceTable.taxAmount}), 0)` })
    .from(developerOsFinanceTable)
    .where(
      and(
        eq(developerOsFinanceTable.type, "income"),
        gte(developerOsFinanceTable.date, dates.monthStart),
        lte(developerOsFinanceTable.date, dates.today),
      ),
    );
  const [expenses] = await db
    .select({ value: sql<string>`coalesce(sum(${developerOsFinanceTable.amount}), 0)` })
    .from(developerOsFinanceTable)
    .where(
      and(
        eq(developerOsFinanceTable.type, "expense"),
        gte(developerOsFinanceTable.date, dates.monthStart),
        lte(developerOsFinanceTable.date, dates.today),
      ),
    );
  const [balances] = await db
    .select({ value: sql<string>`coalesce(sum(${developerOsChannelsTable.adBalance}), 0)` })
    .from(developerOsChannelsTable);

  const projects = await db.select().from(developerOsProjectsTable);
  const deadlines: Array<{
    projectId: string;
    projectName: string;
    kind: "domain" | "hosting";
    dueDate: string;
    daysLeft: number;
  }> = [];
  for (const project of projects) {
    for (const [kind, dueDate] of [
      ["domain", project.domainPaidUntil],
      ["hosting", project.hostingPaidUntil],
    ] as const) {
      if (!dueDate) continue;
      const daysLeft = dateDifferenceDays(dates.today, dueDate);
      if (daysLeft <= 7) {
        deadlines.push({
          projectId: project.id,
          projectName: project.name,
          kind,
          dueDate,
          daysLeft,
        });
      }
    }
  }
  deadlines.sort((a, b) => a.daysLeft - b.daysLeft);
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    await Promise.all(
      deadlines
        .filter((item) => item.daysLeft < 5)
        .map(async (deadline) => {
          const eventKey = `deadline:${deadline.projectId}:${deadline.kind}:${deadline.dueDate}`;
          const [reserved] = await db
            .insert(developerOsNotificationEventsTable)
            .values({ eventKey })
            .onConflictDoNothing()
            .returning({
              eventKey: developerOsNotificationEventsTable.eventKey,
            });
          if (!reserved) return;
          const delivered = await sendDeveloperOsTelegramMessage(
            `Напоминание: ${deadline.kind === "domain" ? "домен" : "хостинг"} проекта «${deadline.projectName}» истекает ${deadline.dueDate} (${deadline.daysLeft} дн.).`,
          );
          if (!delivered) {
            await db
              .delete(developerOsNotificationEventsTable)
              .where(
                eq(developerOsNotificationEventsTable.eventKey, eventKey),
              );
          }
        }),
    );
  }

  const [financeRows, channels] = await Promise.all([
    db
      .select({
        channelId: developerOsFinanceTable.channelId,
        type: developerOsFinanceTable.type,
        category: developerOsFinanceTable.category,
        amount: developerOsFinanceTable.amount,
      })
      .from(developerOsFinanceTable)
      .where(sql`${developerOsFinanceTable.channelId} IS NOT NULL`),
    db
      .select({
        id: developerOsChannelsTable.id,
        name: developerOsChannelsTable.name,
      })
      .from(developerOsChannelsTable),
  ]);
  const roiByChannel = new Map<string, { revenue: number; adSpend: number }>();
  for (const row of financeRows) {
    if (!row.channelId) continue;
    const aggregate = roiByChannel.get(row.channelId) ?? {
      revenue: 0,
      adSpend: 0,
    };
    if (row.type === "income") aggregate.revenue += numberValue(row.amount);
    if (row.type === "expense" && row.category === "ads") {
      aggregate.adSpend += numberValue(row.amount);
    }
    roiByChannel.set(row.channelId, aggregate);
  }
  const channelROI = channels.map((channel) => {
    const aggregate = roiByChannel.get(channel.id) ?? {
      revenue: 0,
      adSpend: 0,
    };
    return {
      channelId: channel.id,
      channelName: channel.name,
      revenue: Math.round(aggregate.revenue * 100) / 100,
      adSpend: Math.round(aggregate.adSpend * 100) / 100,
      roiPercent:
        aggregate.adSpend > 0
          ? Math.round(
              ((aggregate.revenue - aggregate.adSpend) /
                aggregate.adSpend) *
                10_000,
            ) / 100
          : null,
    };
  });

  const [projectActivity, docActivity, dealActivity, financeActivity, contentActivity] =
    await Promise.all([
      db
        .select({
          id: developerOsProjectsTable.id,
          title: developerOsProjectsTable.name,
          occurredAt: developerOsProjectsTable.updatedAt,
        })
        .from(developerOsProjectsTable)
        .orderBy(desc(developerOsProjectsTable.updatedAt))
        .limit(10),
      db
        .select({
          id: developerOsDocsTable.id,
          title: developerOsDocsTable.title,
          occurredAt: developerOsDocsTable.updatedAt,
        })
        .from(developerOsDocsTable)
        .orderBy(desc(developerOsDocsTable.updatedAt))
        .limit(10),
      db
        .select({
          id: developerOsDealsTable.id,
          title: developerOsDealsTable.clientName,
          occurredAt: developerOsDealsTable.updatedAt,
        })
        .from(developerOsDealsTable)
        .orderBy(desc(developerOsDealsTable.updatedAt))
        .limit(10),
      db
        .select({
          id: developerOsFinanceTable.id,
          title: developerOsFinanceTable.description,
          date: developerOsFinanceTable.date,
          occurredAt: developerOsFinanceTable.createdAt,
        })
        .from(developerOsFinanceTable)
        .orderBy(desc(developerOsFinanceTable.createdAt))
        .limit(10),
      db
        .select({
          id: developerOsContentTable.id,
          title: developerOsContentTable.title,
          occurredAt: developerOsContentTable.updatedAt,
        })
        .from(developerOsContentTable)
        .orderBy(desc(developerOsContentTable.updatedAt))
        .limit(10),
    ]);
  const recentActivity: Array<{
    id: string;
    kind: "project" | "doc" | "deal" | "finance" | "content";
    title: string;
    occurredAt: string;
  }> = [
    ...projectActivity.map((item) => ({
      id: `project:${item.id}`,
      kind: "project" as const,
      title: `Проект: ${item.title}`,
      occurredAt: item.occurredAt.toISOString(),
    })),
    ...docActivity.map((item) => ({
      id: `doc:${item.id}`,
      kind: "doc" as const,
      title: `Документ: ${item.title}`,
      occurredAt: item.occurredAt.toISOString(),
    })),
    ...dealActivity.map((item) => ({
      id: `deal:${item.id}`,
      kind: "deal" as const,
      title: `Сделка: ${item.title}`,
      occurredAt: item.occurredAt.toISOString(),
    })),
    ...financeActivity.map((item) => ({
      id: `finance:${item.id}`,
      kind: "finance" as const,
      title: item.title || "Финансовая запись",
      occurredAt: item.occurredAt.toISOString(),
    })),
    ...contentActivity.map((item) => ({
      id: `content:${item.id}`,
      kind: "content" as const,
      title: `Публикация: ${item.title}`,
      occurredAt: item.occurredAt.toISOString(),
    })),
  ]
    .sort(
      (a, b) =>
        new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    )
    .slice(0, 12);

  return {
    activeProjects: Number(projectCount?.value ?? 0),
    monthlyRevenue: numberValue(income?.value),
    monthlyTax: numberValue(tax?.value),
    monthlyExpenses: numberValue(expenses?.value),
    adBalance: numberValue(balances?.value),
    deadlines,
    recentActivity,
    channelROI,
  };
}

function isPublicIpAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const octets = address.split(".").map(Number);
    if (octets.length !== 4 || octets.some((part) => part < 0 || part > 255)) {
      return false;
    }
    const [a, b] = octets;
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0) ||
      a >= 224
    );
  }
  if (version === 6) {
    const normalized = address.toLowerCase().split("%")[0];
    if (normalized.startsWith("::ffff:")) {
      const mapped = normalized.slice(7);
      if (isIP(mapped) === 4) return isPublicIpAddress(mapped);
      return false;
    }
    const firstHextet = Number.parseInt(normalized.split(":")[0] || "0", 16);
    return firstHextet >= 0x2000 && firstHextet <= 0x3fff;
  }
  return false;
}

async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new DeveloperOsServiceError("У проекта указан некорректный URL.", 400);
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !host.includes(".") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    isIP(host)
  ) {
    throw new DeveloperOsServiceError(
      "Разрешены только публичные HTTP/HTTPS-адреса.",
      400,
    );
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new DeveloperOsServiceError(
      "Домен проекта не разрешается в публичный IP-адрес.",
      400,
    );
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new DeveloperOsServiceError(
      "Проверка внутренних и локальных адресов запрещена.",
      400,
    );
  }
  return url;
}

const healthRedirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxHealthRedirects = 5;
const healthRequestTimeoutMs = 15_000;

async function fetchPublicProjectResponse(
  initialUrl: URL,
  method: "HEAD" | "GET",
): Promise<{ response: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;

  for (let redirects = 0; redirects <= maxHealthRedirects; redirects += 1) {
    // Follow redirects one hop at a time so every destination is checked
    // against the public-address policy before the server requests it.
    const publicUrl = await validatePublicHttpUrl(currentUrl.toString());
    const response = await fetch(publicUrl, {
      method,
      ...(method === "GET" ? { headers: { Range: "bytes=0-0" } } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(healthRequestTimeoutMs),
    });

    if (!healthRedirectStatuses.has(response.status)) {
      return { response, finalUrl: publicUrl };
    }

    const location = response.headers.get("location");
    if (!location) {
      return { response, finalUrl: publicUrl };
    }

    await response.body?.cancel().catch(() => undefined);
    if (redirects === maxHealthRedirects) {
      throw new DeveloperOsServiceError(
        "Сайт превысил лимит перенаправлений.",
        502,
      );
    }

    try {
      currentUrl = new URL(location, publicUrl);
    } catch {
      throw new DeveloperOsServiceError(
        "Сайт перенаправил на некорректный URL.",
        502,
      );
    }
  }

  throw new DeveloperOsServiceError(
    "Сайт превысил лимит перенаправлений.",
    502,
  );
}

async function checkProjectHealth(
  project: ProjectRow,
): Promise<HealthCheckItem> {
  const urlText = project.liveUrl;
  if (!urlText) {
    return {
      projectId: project.id,
      projectName: project.name,
      url: "",
      status: "error",
      httpStatus: null,
      responseMs: null,
      error: "У проекта не задана ссылка на демо.",
    };
  }
  try {
    const url = await validatePublicHttpUrl(urlText);
    const startedAt = Date.now();
    let result = await fetchPublicProjectResponse(url, "HEAD");
    let response = result.response;
    if (response.status === 405 || response.status === 501) {
      await response.body?.cancel().catch(() => undefined);
      result = await fetchPublicProjectResponse(result.finalUrl, "GET");
      response = result.response;
    }
    await response.body?.cancel().catch(() => undefined);
    const responseMs = Math.max(0, Date.now() - startedAt);
    return {
      projectId: project.id,
      projectName: project.name,
      url: result.finalUrl.toString(),
      status: response.status >= 200 && response.status < 300 ? "ok" : "error",
      httpStatus: response.status,
      responseMs,
      error:
        response.status >= 200 && response.status < 300
          ? null
          : response.status >= 300 && response.status < 400
            ? "Перенаправление не проверялось."
            : `HTTP ${response.status}`,
    };
  } catch (error) {
    return {
      projectId: project.id,
      projectName: project.name,
      url: urlText,
      status: "error",
      httpStatus: null,
      responseMs: null,
      error:
        error instanceof DeveloperOsServiceError
          ? error.message
          : "Сайт не ответил за отведённое время.",
    };
  }
}

export async function checkDeveloperOsProjectHealth(
  projectIds?: string[],
  options: { keepAliveOnly?: boolean; seedIfNeeded?: boolean } = {},
) {
  if (options.seedIfNeeded !== false) {
    await ensureDeveloperOsSeed();
  }
  const projects = await db
    .select()
    .from(developerOsProjectsTable)
    .where(
      and(
        sql`${developerOsProjectsTable.liveUrl} IS NOT NULL`,
        projectIds?.length
          ? inArray(developerOsProjectsTable.id, projectIds)
          : undefined,
        options.keepAliveOnly
          ? eq(developerOsProjectsTable.category, "b2b_crm")
          : undefined,
        options.keepAliveOnly
          ? inArray(developerOsProjectsTable.status, [
              "live_demo",
              "prod",
              "production",
            ])
          : undefined,
      ),
    )
    .orderBy(developerOsProjectsTable.name)
    .limit(100);
  const results: HealthCheckItem[] = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < projects.length) {
      const project = projects[cursor++];
      if (project) results.push(await checkProjectHealth(project));
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, projects.length) }, worker));
  const checkedAt = new Date();
  await Promise.all(
    results.map((result) =>
      db
        .update(developerOsProjectsTable)
        .set({
          lastHttpStatus: result.httpStatus,
          lastResponseMs: result.responseMs,
          lastCheckedAt: checkedAt,
        })
        .where(eq(developerOsProjectsTable.id, result.projectId)),
    ),
  );
  for (const result of results) {
    if (result.status === "ok") {
      healthFailureStates.delete(result.projectId);
      continue;
    }

    const state = healthFailureStates.get(result.projectId) ?? {
      consecutiveFailures: 0,
      notified: false,
    };
    state.consecutiveFailures += 1;
    healthFailureStates.set(result.projectId, state);

    if (state.consecutiveFailures !== 2 || state.notified) continue;

    state.notified = true;
    await sendDeveloperOsTelegramMessage(
      `Health Check: сайт проекта «${result.projectName}» недоступен (${result.url}). ${result.error ?? ""}`,
    );
  }
  return { checkedAt: checkedAt.toISOString(), results };
}
