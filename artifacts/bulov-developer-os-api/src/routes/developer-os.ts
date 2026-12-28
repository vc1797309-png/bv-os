import { Router, type RequestHandler, type Response } from "express";
import { timingSafeEqual } from "node:crypto";
import {
  CheckDeveloperOsProjectHealthBody,
  CheckDeveloperOsProjectHealthResponse,
  CreateDeveloperOsProjectTaskBody,
  CreateDeveloperOsProjectTaskParams,
  CreateDeveloperOsProjectTaskResponse,
  CreateDeveloperOsChannelBody,
  CreateDeveloperOsChannelResponse,
  CreateDeveloperOsContentBody,
  CreateDeveloperOsContentResponse,
  CreateDeveloperOsDealBody,
  CreateDeveloperOsDealResponse,
  CreateDeveloperOsDocBody,
  CreateDeveloperOsDocResponse,
  CreateDeveloperOsFinanceRecordBody,
  CreateDeveloperOsFinanceRecordResponse,
  CreateDeveloperOsProjectBody,
  CreateDeveloperOsProjectResponse,
  CreateDeveloperOsUtmLinkBody,
  CreateDeveloperOsUtmLinkParams,
  CreateDeveloperOsUtmLinkResponse,
  DeleteDeveloperOsChannelParams,
  DeleteDeveloperOsContentParams,
  DeleteDeveloperOsDealParams,
  DeleteDeveloperOsDocParams,
  DeleteDeveloperOsFinanceRecordParams,
  DeleteDeveloperOsProjectParams,
  DeleteDeveloperOsProjectTaskParams,
  DeleteDeveloperOsProjectTaskResponse,
  GetDeveloperOsDashboardResponse,
  GetDeveloperOsProjectVaultParams,
  GetDeveloperOsProjectVaultResponse,
  GetDeveloperOsSessionResponse,
  ListDeveloperOsChannelsResponse,
  ListDeveloperOsContentResponse,
  ListDeveloperOsDealsQueryParams,
  ListDeveloperOsDealsResponse,
  ListDeveloperOsDocsQueryParams,
  ListDeveloperOsDocsResponse,
  ListDeveloperOsFinanceResponse,
  ListDeveloperOsProjectsQueryParams,
  ListDeveloperOsProjectsResponse,
  ListDeveloperOsProjectTasksResponse,
  LookupDeveloperOsInnBody,
  LookupDeveloperOsInnResponse,
  LoginDeveloperOsBody,
  LoginDeveloperOsResponse,
  SyncDeveloperOsGithubResponse,
  UpdateDeveloperOsChannelBody,
  UpdateDeveloperOsChannelParams,
  UpdateDeveloperOsChannelResponse,
  UpdateDeveloperOsContentBody,
  UpdateDeveloperOsContentParams,
  UpdateDeveloperOsContentResponse,
  UpdateDeveloperOsDealBody,
  UpdateDeveloperOsDealParams,
  UpdateDeveloperOsDealResponse,
  UpdateDeveloperOsDocBody,
  UpdateDeveloperOsDocParams,
  UpdateDeveloperOsDocResponse,
  UpdateDeveloperOsFinanceRecordBody,
  UpdateDeveloperOsFinanceRecordParams,
  UpdateDeveloperOsFinanceRecordResponse,
  UpdateDeveloperOsProjectBody,
  UpdateDeveloperOsProjectParams,
  UpdateDeveloperOsProjectResponse,
  UpdateDeveloperOsProjectVaultBody,
  UpdateDeveloperOsProjectVaultParams,
  UpdateDeveloperOsProjectVaultResponse,
  ReceiveDeveloperOsLeadBody,
  ReceiveDeveloperOsLeadResponse,
  SearchDeveloperOsCredentialsBody,
  SearchDeveloperOsCredentialsResponse,
  UpdateDeveloperOsProjectTaskBody,
  UpdateDeveloperOsProjectTaskParams,
  UpdateDeveloperOsProjectTaskResponse,
} from "@workspace/api-zod";
import {
  clearDeveloperOsCookieHeader,
  createDeveloperOsSession,
  developerOsCookieHeader,
  developerOsSessionFromRequest,
  verifyDeveloperOsPassword,
} from "../lib/developer-os-auth";
import {
  createDeveloperOsBackup,
  getDeveloperOsLastBackupStatus,
} from "../lib/developer-os-backup";
import { DeveloperOsServiceError } from "../lib/developer-os-errors";
import {
  lookupDeveloperOsInn,
  sendDeveloperOsTelegramMessage,
  answerDeveloperOsTelegramCallback,
  editDeveloperOsTelegramMessage,
} from "../lib/developer-os-integrations";
import {
  checkDeveloperOsProjectHealth,
  createDeveloperOsProjectTask,
  createDeveloperOsChannel,
  createDeveloperOsContent,
  createDeveloperOsDeal,
  createDeveloperOsWebhookLead,
  createDeveloperOsDoc,
  createDeveloperOsFinanceRecord,
  createDeveloperOsProject,
  createDeveloperOsUtmLink,
  deleteDeveloperOsChannel,
  deleteDeveloperOsContent,
  deleteDeveloperOsDeal,
  deleteDeveloperOsDoc,
  deleteDeveloperOsFinanceRecord,
  deleteDeveloperOsProject,
  deleteDeveloperOsProjectTask,
  getDeveloperOsDashboard,
  getPublicDeveloperOsShowcase,
  getWebsiteLeadIntegrationStatus,
  createDeveloperOsWebsiteLead,
  createDeveloperOsWebsiteTestLead,
  getDeveloperOsProjectVault,
  listDeveloperOsChannels,
  listDeveloperOsContent,
  listDeveloperOsDeals,
  listDeveloperOsDocs,
  listDeveloperOsFinance,
  listDeveloperOsProjects,
  listDeveloperOsProjectTasks,
  searchDeveloperOsCredentials,
  syncDeveloperOsGithub,
  updateDeveloperOsChannel,
  updateDeveloperOsContent,
  updateDeveloperOsDeal,
  updateDeveloperOsDoc,
  updateDeveloperOsFinanceRecord,
  updateDeveloperOsProject,
  updateDeveloperOsProjectTask,
  updateDeveloperOsProjectVault,
  updateDeveloperOsAvailability,
} from "../lib/developer-os-service";

type Parseable<T> = {
  safeParse: (
    value: unknown,
  ) => {
    success: boolean;
    data?: T;
    error?: {
      issues: Array<{ path: PropertyKey[]; message: string }>;
    };
  };
};

const router = Router();

function parseRequest<T>(
  schema: Parseable<T>,
  value: unknown,
  res: Response,
): T | null {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const details = (parsed.error?.issues ?? [])
      .map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`)
      .join("; ");
    res.status(400).json({ error: details || "Некорректный запрос." });
    return null;
  }
  return parsed.data as T;
}

function sendValidated<T>(
  schema: Parseable<T>,
  value: unknown,
  res: Response,
  status = 200,
): void {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    res.status(500).json({ error: "Ответ API не прошёл проверку схемы." });
    return;
  }
  // Send the original object so date-only values remain YYYY-MM-DD on the wire.
  res.status(status).json(value);
}

function ownerOnly(req: Parameters<RequestHandler>[0], res: Response): boolean {
  if (developerOsSessionFromRequest(req)) return true;
  res.status(401).json({ error: "Войдите в личное рабочее пространство." });
  return false;
}

function sameOrigin(req: Parameters<RequestHandler>[0], res: Response): boolean {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = req
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const requestHost = req.get("host")?.toLowerCase();
    if (originHost === forwardedHost || originHost === requestHost) return true;
  } catch {
    // Fall through to the rejection below.
  }
  res.status(403).json({ error: "Запрос отклонён: источник не совпадает." });
  return false;
}

function validWebhookSecret(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalTextWithin(value: unknown, maxLength: number): boolean {
  return (
    value === undefined ||
    (typeof value === "string" && value.length <= maxLength)
  );
}

function optionalNumberWithin(value: unknown, max: number): boolean {
  return (
    value === undefined ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= max)
  );
}

function validWebsiteLeadBody(body: Record<string, unknown>): boolean {
  const clientName =
    typeof body.clientName === "string" ? body.clientName.trim() : "";
  const contact = typeof body.contact === "string" ? body.contact.trim() : "";
  if (!clientName || clientName.length > 200 || !contact || contact.length > 240) {
    return false;
  }
  const textFields: Array<[string, number]> = [
    ["preferredMessenger", 80],
    ["message", 5000],
    ["sourceSection", 160],
    ["selectedProjectName", 160],
    ["website_url", 2000],
    ["pageUrl", 2000],
  ];
  if (textFields.some(([key, max]) => !optionalTextWithin(body[key], max))) {
    return false;
  }

  const calculator = body.calculatorData;
  if (calculator !== undefined) {
    if (!isObjectRecord(calculator)) return false;
    if (
      !optionalTextWithin(calculator.projectType, 160) ||
      !optionalTextWithin(calculator.materialsOption, 240) ||
      !optionalNumberWithin(calculator.estimatedPrice, 1_000_000_000) ||
      !optionalNumberWithin(calculator.estimatedDays, 10_000)
    ) {
      return false;
    }
    if (
      calculator.modules !== undefined &&
      (!Array.isArray(calculator.modules) ||
        calculator.modules.length > 40 ||
        calculator.modules.some(
          (item) => typeof item !== "string" || item.length > 160,
        ))
    ) {
      return false;
    }
  }

  const utm = body.utm;
  if (utm !== undefined) {
    if (!isObjectRecord(utm)) return false;
    if (
      !optionalTextWithin(utm.source, 160) ||
      !optionalTextWithin(utm.medium, 160) ||
      !optionalTextWithin(utm.campaign, 160)
    ) {
      return false;
    }
  }
  if (typeof body.pageUrl === "string") {
    try {
      new URL(body.pageUrl);
    } catch {
      return false;
    }
  }
  return true;
}

async function callTelegramBotApi(
  method: "setWebhook" | "getWebhookInfo",
  payload: Record<string, unknown>,
) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { configured: false, ok: false };
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    },
  );
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DeveloperOsServiceError(
      "Telegram Bot API временно недоступен.",
      502,
    );
  }
  return data as { ok: boolean; result?: unknown };
}

function isWebsiteOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  if (origin === "https://developer-omsk.ru") return true;
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && url.hostname === "localhost";
  } catch {
    return false;
  }
}

function setWebsiteCors(req: Parameters<RequestHandler>[0], res: Response): void {
  const origin = req.get("origin");
  if (isWebsiteOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin!);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
}

const websiteLeadRateLimit = new Map<string, { count: number; resetAt: number }>();

const endpoint =
  (handler: RequestHandler): RequestHandler =>
  async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      if (error instanceof DeveloperOsServiceError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: "Не удалось выполнить запрос." });
    }
  };

router.options("/integrations/website-lead", (req, res) => {
  setWebsiteCors(req, res);
  res.status(204).end();
});

router.post(
  "/integrations/website-lead",
  endpoint(async (req, res) => {
    setWebsiteCors(req, res);
    const expectedSecret = process.env.WEBHOOK_SECRET;
    if (!expectedSecret || expectedSecret.length < 16) {
      res.status(503).json({ error: "Вебхук пока не настроен." });
      return;
    }
    const providedSecret = req.get("x-api-key") ?? "";
    if (!validWebhookSecret(providedSecret, expectedSecret)) {
      res.status(401).json({ error: "Неверный API-ключ." });
      return;
    }

    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const state = websiteLeadRateLimit.get(ip);
    if (!state || state.resetAt <= now) {
      websiteLeadRateLimit.set(ip, { count: 1, resetAt: now + 60_000 });
    } else if (state.count >= 5) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Слишком много заявок. Повторите позже." });
      return;
    } else {
      state.count += 1;
    }

    if (!isObjectRecord(req.body) || !validWebsiteLeadBody(req.body)) {
      res.status(400).json({ error: "Переданы некорректные данные заявки." });
      return;
    }
    const body = req.body;
    if (typeof body.website_url === "string" && body.website_url.trim()) {
      res.status(200).json({
        ok: true,
        leadNumber: "OMSK-0000",
        estimatedResponseTime: "в течение 2 часов",
      });
      return;
    }

    const result = await createDeveloperOsWebsiteLead(body as never);
    res.status(201).json({
      ok: true,
      leadNumber: result.leadNumber,
      estimatedResponseTime: "в течение 2 часов",
    });
  }),
);

router.options("/public/showcase", (req, res) => {
  setWebsiteCors(req, res);
  res.status(204).end();
});

router.get(
  "/public/showcase",
  endpoint(async (req, res) => {
    setWebsiteCors(req, res);
    res.setHeader("Cache-Control", "public, max-age=60");
    res.status(200).json(await getPublicDeveloperOsShowcase());
  }),
);

router.get(
  "/developer-os/integrations/website",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    res.setHeader("Cache-Control", "no-store, private");
    res.json(await getWebsiteLeadIntegrationStatus());
  }),
);

router.patch(
  "/developer-os/integrations/website/availability",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const body = req.body as Record<string, unknown>;
    if (
      typeof body.isAvailable !== "boolean" ||
      typeof body.freeSlots !== "number" ||
      typeof body.nextWindowText !== "string"
    ) {
      res.status(400).json({ error: "Переданы некорректные настройки доступности." });
      return;
    }
    const availability = await updateDeveloperOsAvailability({
      isAvailable: body.isAvailable,
      freeSlots: body.freeSlots,
      nextWindowText: body.nextWindowText,
    });
    res.json({ availability });
  }),
);

router.post(
  "/developer-os/integrations/website/test-lead",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const result = await createDeveloperOsWebsiteTestLead();
    res.status(201).json({
      ok: true,
      leadNumber: result.leadNumber,
      estimatedResponseTime: "в течение 2 часов",
    });
  }),
);

router.get(
  "/developer-os/backup/status",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    res.setHeader("Cache-Control", "no-store, private");
    res.json({
      status: await getDeveloperOsLastBackupStatus(),
      telegramConfigured: Boolean(
        process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID,
      ),
      githubConfigured: Boolean(
        process.env.GITHUB_BACKUP_TOKEN &&
          process.env.GITHUB_BACKUP_REPO?.trim(),
      ),
    });
  }),
);

router.post(
  "/developer-os/backup/run",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const result = await createDeveloperOsBackup({
      sendToTelegram: true,
      pushToGithub: true,
    });
    res.status(200).json({
      telegram: result.telegram,
      github: result.github,
      error: result.error,
    });
  }),
);

router.get(
  "/developer-os/backup/download",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const result = await createDeveloperOsBackup({
      sendToTelegram: false,
      pushToGithub: false,
    });
    const created = new Date(result.backup.createdAt);
    const omsk = new Date(created.getTime() + 6 * 60 * 60 * 1000)
      .toISOString()
      .replace(/[:.]/g, "-");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="bv-os-backup-${omsk}.json"`,
    );
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.status(200).send(JSON.stringify(result.backup, null, 2));
  }),
);

router.post(
  "/developer-os/integrations/telegram/setup-webhook",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (
      !token ||
      !chatId ||
      !secret ||
      secret.length < 16 ||
      secret.length > 256 ||
      !/^[A-Za-z0-9_-]+$/.test(secret)
    ) {
      res.status(503).json({
        error:
          "Для Telegram нужны TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID и корректный TELEGRAM_WEBHOOK_SECRET.",
      });
      return;
    }
    const configuredBase = process.env.TELEGRAM_WEBHOOK_BASE_URL?.trim();
    const deployedDomain =
      process.env.NODE_ENV === "production"
        ? process.env.REPLIT_DOMAINS?.split(",")[0]?.trim()
        : undefined;
    const baseUrl =
      configuredBase || (deployedDomain ? `https://${deployedDomain}` : "");
    let webhookUrl: URL;
    try {
      webhookUrl = new URL("/api/webhooks/telegram", baseUrl);
    } catch {
      res.status(503).json({
        error: "Telegram webhook можно подключить только на публичном HTTPS-сайте.",
      });
      return;
    }
    if (webhookUrl.protocol !== "https:") {
      res.status(503).json({
        error: "Telegram webhook можно подключить только на публичном HTTPS-сайте.",
      });
      return;
    }
    const result = await callTelegramBotApi("setWebhook", {
      url: webhookUrl.toString(),
      secret_token: secret,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
    });
    res.status(200).json(result);
  }),
);

router.get(
  "/developer-os/integrations/telegram/webhook-info",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    if (!process.env.TELEGRAM_BOT_TOKEN) {
      res.status(503).json({ error: "TELEGRAM_BOT_TOKEN не настроен." });
      return;
    }
    const result = await callTelegramBotApi("getWebhookInfo", {});
    res.status(200).json(result);
  }),
);

router.post(
  "/webhooks/telegram",
  endpoint(async (req, res) => {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || secret.length < 16) {
      res.status(503).json({ error: "Telegram webhook secret не настроен." });
      return;
    }
    const provided = req.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (!validWebhookSecret(provided, secret)) {
      res.status(401).json({ error: "Неверный секрет Telegram webhook." });
      return;
    }

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      res.status(400).json({ error: "Некорректное обновление Telegram." });
      return;
    }
    const update = req.body as {
      message?: { chat?: { id?: number }; text?: string };
      callback_query?: {
        id?: string;
        data?: string;
        message?: {
          chat?: { id?: number };
          message_id?: number;
          text?: string;
        };
      };
    };
    const callbackChatId = update.callback_query?.message?.chat?.id;
    const messageChatId = update.message?.chat?.id;
    const chatId = callbackChatId ?? messageChatId;
    const expectedChatId = process.env.TELEGRAM_CHAT_ID;
    if (
      !chatId ||
      !expectedChatId ||
      String(chatId) !== expectedChatId
    ) {
      res.status(200).json({ ok: true });
      return;
    }

    if (update.callback_query) {
      const callback = update.callback_query;
      const callbackId = callback.id ?? "";
      const data = callback.data ?? "";
      const match =
        /^deal_stage:([0-9a-f-]{36}):(call_estimate|contract_30|in_work|closed_lost)$/i.exec(
          data,
        );
      if (match) {
        const [, dealId, stage] = match;
        const updated = await updateDeveloperOsDeal(dealId, { stage });
        if (updated) {
          const stageLabels: Record<string, string> = {
            call_estimate: "Созвон",
            contract_30: "Договор / аванс 30%",
            in_work: "В разработке",
            closed_lost: "Отказ",
          };
          if (callbackId) {
            await answerDeveloperOsTelegramCallback(
              callbackId,
              "Этап сделки обновлён",
            );
          }
          if (callback.message?.message_id) {
            await editDeveloperOsTelegramMessage(
              chatId,
              callback.message.message_id,
              `${callback.message.text ?? "Заявка с developer-omsk.ru"}\n\n✅ Статус обновлён: ${stageLabels[stage]}`,
            );
          }
        } else if (callbackId) {
          await answerDeveloperOsTelegramCallback(
            callbackId,
            "Сделка не найдена",
          );
        }
      } else if (data === "run_backup") {
        await createDeveloperOsBackup({
          sendToTelegram: true,
          pushToGithub: true,
        });
        if (callbackId) {
          await answerDeveloperOsTelegramCallback(
            callbackId,
            "Резервная копия запущена",
          );
        }
      } else if (callbackId) {
        await answerDeveloperOsTelegramCallback(callbackId, "Команда не найдена");
      }
      res.status(200).json({ ok: true });
      return;
    }

    const text = update.message?.text?.trim();
    if (!text) {
      res.status(200).json({ ok: true });
      return;
    }

    const parts = text.split(/\s+/);
    const command = parts[0].toLowerCase().split("@")[0];
    let reply = "Команда не распознана. Отправьте /help.";

    if (command === "/start" || command === "/help") {
      reply = [
        "Команды BV OS (Омск UTC+6):",
        "/stats /сводка — сводка за месяц",
        "/leads /лиды — последние активные лиды",
        "/расход <сумма> <категория> <описание>",
        "/доход <сумма> <физ|юр> <описание>",
        "/идея <текст>",
        "/бэкап — мгновенный резервный дамп",
      ].join("\n");
    } else if (command === "/stats" || command === "/сводка") {
      const dashboard = await getDeveloperOsDashboard();
      reply = [
        "Сводка за текущий месяц:",
        `Активные проекты: ${dashboard.activeProjects}`,
        `Выручка: ${dashboard.monthlyRevenue.toFixed(2)} ₽`,
        `Налог НПД: ${dashboard.monthlyTax.toFixed(2)} ₽`,
        `Расходы: ${dashboard.monthlyExpenses.toFixed(2)} ₽`,
        `Баланс рекламы: ${dashboard.adBalance.toFixed(2)} ₽`,
        "Ближайшие дедлайны:",
        ...(dashboard.deadlines.length
          ? dashboard.deadlines.slice(0, 5).map((item) =>
              `${item.projectName}: ${item.dueDate} (${item.daysLeft} дн.)`,
            )
          : ["нет"]),
      ].join("\n");
    } else if (command === "/leads" || command === "/лиды") {
      const deals = (await listDeveloperOsDeals()).filter(
        (deal) =>
          !["closed_won", "closed_lost"].includes(deal.stage),
      );
      reply = deals.length
        ? deals
            .slice(0, 5)
            .map(
              (deal) =>
                `• ${deal.clientName} — ${deal.totalAmount} ₽ · ${deal.tariff} · ${deal.stage}`,
            )
            .join("\n")
        : "Активных сделок пока нет.";
    } else if (command === "/расход") {
      const amount = Number(parts[1]);
      const categoryInput = (parts[2] ?? "").toLowerCase();
      const description = parts.slice(3).join(" ").trim();
      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 1_000_000_000 ||
        !description
      ) {
        reply =
          "Использование: /расход <сумма> <категория> <описание>";
      } else {
        const categoryMap: Record<string, string> = {
          хостинг: "hosting",
          домен: "domain",
          "ии/api": "ai_api",
          ии: "ai_api",
          api: "ai_api",
          реклама: "ads",
        };
        const category = categoryMap[categoryInput] ?? "other";
        const partsOmsk = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Omsk",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(new Date());
        const date = `${partsOmsk.find((item) => item.type === "year")?.value}-${partsOmsk.find((item) => item.type === "month")?.value}-${partsOmsk.find((item) => item.type === "day")?.value}`;
        await createDeveloperOsFinanceRecord({
          type: "expense",
          category,
          amount,
          date,
          description,
        });
        reply = `Расход ${amount.toFixed(2)} ₽ сохранён: ${description}`;
      }
    } else if (command === "/доход") {
      const amount = Number(parts[1]);
      const taxType = (parts[2] ?? "").toLowerCase().trim();
      const description = parts.slice(3).join(" ").trim();
      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 1_000_000_000 ||
        !["физ", "юр"].includes(taxType) ||
        !description
      ) {
        reply =
          "Использование: /доход <сумма> <физ|юр> <описание>";
      } else {
        const partsOmsk = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Omsk",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(new Date());
        const date = `${partsOmsk.find((item) => item.type === "year")?.value}-${partsOmsk.find((item) => item.type === "month")?.value}-${partsOmsk.find((item) => item.type === "day")?.value}`;
        const record = await createDeveloperOsFinanceRecord({
          type: "income",
          category: "client_pay",
          amount,
          clientType: taxType === "физ" ? "fiz_4" : "yur_6",
          date,
          description,
        });
        reply = `Доход ${amount.toFixed(2)} ₽ сохранён. Налог НПД: ${record.taxAmount} ₽`;
      }
    } else if (command === "/идея") {
      const idea = text.replace(/^\/идея(?:@\S+)?\s*/u, "").trim();
      if (!idea) {
        reply = "Использование: /идея <текст>";
      } else {
        await createDeveloperOsContent({
          title: idea.slice(0, 200),
          stage: "idea",
          postText: idea,
        });
        reply = "Идея сохранена в контент-план.";
      }
    } else if (command === "/бэкап") {
      await createDeveloperOsBackup({
        sendToTelegram: true,
        pushToGithub: true,
      });
      reply = "Резервная копия запущена.";
    }

    await sendDeveloperOsTelegramMessage(reply);
    res.status(200).json({ ok: true });
  }),
);

router.post(
  "/webhooks/leads",
  endpoint(async (req, res) => {
    const expectedSecret = process.env.WEBHOOK_SECRET;
    if (!expectedSecret || expectedSecret.length < 16) {
      res.status(503).json({ error: "Вебхук пока не настроен." });
      return;
    }
    const providedSecret = req.get("x-webhook-secret") ?? "";
    if (!validWebhookSecret(providedSecret, expectedSecret)) {
      res.status(401).json({ error: "Неверный секрет вебхука." });
      return;
    }
    const input = parseRequest(ReceiveDeveloperOsLeadBody, req.body, res);
    if (!input) return;
    const deal = await createDeveloperOsWebhookLead(
      input as unknown as {
        name: string;
        phone: string;
        messenger?: string;
        message?: string;
        utm_source?: string;
      },
    );
    const telegramNotified = await sendDeveloperOsTelegramMessage(
      [
        "Новая заявка с developer-omsk.ru",
        `Имя: ${deal.clientName}`,
        `Контакт: ${deal.phoneOrTg ?? "не указан"}`,
        deal.notes ? `Детали: ${deal.notes}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      {
        inline_keyboard: [
          [
            { text: "📞 Взять в работу", callback_data: `deal_stage:${deal.id}:call_estimate` },
            { text: "💰 Аванс 30%", callback_data: `deal_stage:${deal.id}:contract_30` },
          ],
          [
            { text: "✅ В разработку", callback_data: `deal_stage:${deal.id}:in_work` },
            { text: "❌ Отказ", callback_data: `deal_stage:${deal.id}:closed_lost` },
          ],
        ],
      },
    );
    sendValidated(
      ReceiveDeveloperOsLeadResponse,
      { dealId: deal.id, telegramNotified },
      res,
      201,
    );
  }),
);

const lookupInnHandler = endpoint(async (req, res) => {
  if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
  const input = parseRequest(LookupDeveloperOsInnBody, req.body, res);
  if (!input) return;
  const data = await lookupDeveloperOsInn(input.inn);
  sendValidated(LookupDeveloperOsInnResponse, data, res);
});
router.post("/dadata/inn", lookupInnHandler);
router.post("/developer-os/dadata/inn", lookupInnHandler);

router.get(
  "/developer-os/auth/session",
  endpoint(async (req, res) => {
    const session = developerOsSessionFromRequest(req);
    sendValidated(
      GetDeveloperOsSessionResponse,
      { authenticated: Boolean(session), expiresAt: session?.expiresAt ?? null },
      res,
    );
  }),
);

router.post(
  "/developer-os/auth/login",
  endpoint(async (req, res) => {
    if (!sameOrigin(req, res)) return;
    const input = parseRequest(LoginDeveloperOsBody, req.body, res);
    if (!input) return;
    await verifyDeveloperOsPassword(req, input.password);
    const session = createDeveloperOsSession();
    res.setHeader("Set-Cookie", developerOsCookieHeader(session.cookieValue));
    sendValidated(
      LoginDeveloperOsResponse,
      { authenticated: true, expiresAt: session.expiresAt },
      res,
    );
  }),
);

router.post(
  "/developer-os/auth/logout",
  endpoint(async (req, res) => {
    if (!sameOrigin(req, res)) return;
    res.setHeader("Set-Cookie", clearDeveloperOsCookieHeader());
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/dashboard",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const data = await getDeveloperOsDashboard();
    sendValidated(GetDeveloperOsDashboardResponse, data, res);
  }),
);

router.get(
  "/developer-os/projects",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const query = parseRequest(ListDeveloperOsProjectsQueryParams, req.query, res);
    if (!query) return;
    const data = await listDeveloperOsProjects(query);
    sendValidated(ListDeveloperOsProjectsResponse, data, res);
  }),
);

router.post(
  "/developer-os/projects",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsProjectBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsProject(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsProjectResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/projects/:projectId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsProjectParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsProjectBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsProject(
      params.projectId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Проект не найден." });
      return;
    }
    sendValidated(UpdateDeveloperOsProjectResponse, data, res);
  }),
);

router.delete(
  "/developer-os/projects/:projectId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsProjectParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsProject(params.projectId))) {
      res.status(404).json({ error: "Проект не найден." });
      return;
    }
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/project-tasks",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const data = await listDeveloperOsProjectTasks();
    sendValidated(ListDeveloperOsProjectTasksResponse, data, res);
  }),
);

router.post(
  "/developer-os/projects/:projectId/tasks",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(CreateDeveloperOsProjectTaskParams, req.params, res);
    if (!params) return;
    const input = parseRequest(CreateDeveloperOsProjectTaskBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsProjectTask(params.projectId, input);
    if (!data) {
      res.status(404).json({ error: "Проект не найден." });
      return;
    }
    sendValidated(CreateDeveloperOsProjectTaskResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/project-tasks/:taskId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsProjectTaskParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsProjectTaskBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsProjectTask(params.taskId, input);
    if (!data) {
      res.status(404).json({ error: "Задача не найдена." });
      return;
    }
    sendValidated(UpdateDeveloperOsProjectTaskResponse, data, res);
  }),
);

router.delete(
  "/developer-os/project-tasks/:taskId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsProjectTaskParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsProjectTask(params.taskId))) {
      res.status(404).json({ error: "Задача не найдена." });
      return;
    }
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/projects/:projectId/vault",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const params = parseRequest(GetDeveloperOsProjectVaultParams, req.params, res);
    if (!params) return;
    const data = await getDeveloperOsProjectVault(params.projectId);
    if (!data) {
      res.status(404).json({ error: "Проект не найден." });
      return;
    }
    sendValidated(GetDeveloperOsProjectVaultResponse, data, res);
  }),
);

router.put(
  "/developer-os/projects/:projectId/vault",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsProjectVaultParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsProjectVaultBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsProjectVault(
      params.projectId,
      input as unknown as {
        demoCredentials: Array<{ role: string; username: string; password: string }>;
        environmentVariables: Array<{ key: string; value: string }>;
      },
    );
    if (!data) {
      res.status(404).json({ error: "Проект не найден." });
      return;
    }
    sendValidated(UpdateDeveloperOsProjectVaultResponse, data, res);
  }),
);

router.post(
  "/developer-os/vault/search",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(SearchDeveloperOsCredentialsBody, req.body, res);
    if (!input) return;
    const data = await searchDeveloperOsCredentials(input.query);
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Pragma", "no-cache");
    sendValidated(SearchDeveloperOsCredentialsResponse, data, res);
  }),
);

const githubSyncHandler = endpoint(async (req, res) => {
  if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
  const data = await syncDeveloperOsGithub();
  sendValidated(SyncDeveloperOsGithubResponse, data, res);
});
router.post("/github-sync", githubSyncHandler);
router.post("/developer-os/github/sync", githubSyncHandler);

router.post(
  "/developer-os/health-check",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CheckDeveloperOsProjectHealthBody, req.body ?? {}, res);
    if (!input) return;
    const data = await checkDeveloperOsProjectHealth(input.projectIds);
    sendValidated(CheckDeveloperOsProjectHealthResponse, data, res);
  }),
);

router.get(
  "/developer-os/docs",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const query = parseRequest(ListDeveloperOsDocsQueryParams, req.query, res);
    if (!query) return;
    const data = await listDeveloperOsDocs(query);
    sendValidated(ListDeveloperOsDocsResponse, data, res);
  }),
);

router.post(
  "/developer-os/docs",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsDocBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsDoc(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsDocResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/docs/:docId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsDocParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsDocBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsDoc(
      params.docId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Документ не найден." });
      return;
    }
    sendValidated(UpdateDeveloperOsDocResponse, data, res);
  }),
);

router.delete(
  "/developer-os/docs/:docId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsDocParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsDoc(params.docId))) {
      res.status(404).json({ error: "Документ не найден." });
      return;
    }
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/channels",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    sendValidated(ListDeveloperOsChannelsResponse, await listDeveloperOsChannels(), res);
  }),
);

router.post(
  "/developer-os/channels",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsChannelBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsChannel(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsChannelResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/channels/:channelId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsChannelParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsChannelBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsChannel(
      params.channelId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Канал не найден." });
      return;
    }
    sendValidated(UpdateDeveloperOsChannelResponse, data, res);
  }),
);

router.delete(
  "/developer-os/channels/:channelId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsChannelParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsChannel(params.channelId))) {
      res.status(404).json({ error: "Канал не найден." });
      return;
    }
    res.status(204).end();
  }),
);

router.post(
  "/developer-os/channels/:channelId/utm",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(CreateDeveloperOsUtmLinkParams, req.params, res);
    if (!params) return;
    const input = parseRequest(CreateDeveloperOsUtmLinkBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsUtmLink(params.channelId, input);
    if (!data) {
      res.status(404).json({ error: "Канал не найден." });
      return;
    }
    sendValidated(CreateDeveloperOsUtmLinkResponse, data, res);
  }),
);

router.get(
  "/developer-os/deals",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    const query = parseRequest(ListDeveloperOsDealsQueryParams, req.query, res);
    if (!query) return;
    sendValidated(ListDeveloperOsDealsResponse, await listDeveloperOsDeals(query.stage), res);
  }),
);

router.post(
  "/developer-os/deals",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsDealBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsDeal(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsDealResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/deals/:dealId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsDealParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsDealBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsDeal(
      params.dealId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Сделка не найдена." });
      return;
    }
    sendValidated(UpdateDeveloperOsDealResponse, data, res);
  }),
);

router.delete(
  "/developer-os/deals/:dealId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsDealParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsDeal(params.dealId))) {
      res.status(404).json({ error: "Сделка не найдена." });
      return;
    }
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/finance",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    sendValidated(ListDeveloperOsFinanceResponse, await listDeveloperOsFinance(), res);
  }),
);

router.post(
  "/developer-os/finance",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsFinanceRecordBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsFinanceRecord(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsFinanceRecordResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/finance/:recordId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsFinanceRecordParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsFinanceRecordBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsFinanceRecord(
      params.recordId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Финансовая запись не найдена." });
      return;
    }
    sendValidated(UpdateDeveloperOsFinanceRecordResponse, data, res);
  }),
);

router.delete(
  "/developer-os/finance/:recordId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsFinanceRecordParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsFinanceRecord(params.recordId))) {
      res.status(404).json({ error: "Финансовая запись не найдена." });
      return;
    }
    res.status(204).end();
  }),
);

router.get(
  "/developer-os/content",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res)) return;
    sendValidated(ListDeveloperOsContentResponse, await listDeveloperOsContent(), res);
  }),
);

router.post(
  "/developer-os/content",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const input = parseRequest(CreateDeveloperOsContentBody, req.body, res);
    if (!input) return;
    const data = await createDeveloperOsContent(
      input as unknown as Record<string, unknown>,
    );
    sendValidated(CreateDeveloperOsContentResponse, data, res, 201);
  }),
);

router.patch(
  "/developer-os/content/:postId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(UpdateDeveloperOsContentParams, req.params, res);
    if (!params) return;
    const input = parseRequest(UpdateDeveloperOsContentBody, req.body, res);
    if (!input) return;
    const data = await updateDeveloperOsContent(
      params.postId,
      input as unknown as Record<string, unknown>,
    );
    if (!data) {
      res.status(404).json({ error: "Публикация не найдена." });
      return;
    }
    sendValidated(UpdateDeveloperOsContentResponse, data, res);
  }),
);

router.delete(
  "/developer-os/content/:postId",
  endpoint(async (req, res) => {
    if (!ownerOnly(req, res) || !sameOrigin(req, res)) return;
    const params = parseRequest(DeleteDeveloperOsContentParams, req.params, res);
    if (!params) return;
    if (!(await deleteDeveloperOsContent(params.postId))) {
      res.status(404).json({ error: "Публикация не найдена." });
      return;
    }
    res.status(204).end();
  }),
);

export default router;
