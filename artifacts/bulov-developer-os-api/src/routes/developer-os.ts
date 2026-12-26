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
    if (!expectedSecret) {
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

    if (
      req.body &&
      typeof req.body === "object" &&
      Boolean((req.body as { website_url?: unknown }).website_url)
    ) {
      res.status(200).json({
        ok: true,
        leadNumber: "OMSK-0000",
        estimatedResponseTime: "в течение 2 часов",
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const clientName =
      typeof body.clientName === "string" ? body.clientName.trim() : "";
    const contact =
      typeof body.contact === "string" ? body.contact.trim() : "";
    if (!clientName || !contact) {
      res.status(400).json({ error: "Укажите имя и контакт." });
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
      githubConfigured: Boolean(process.env.GITHUB_BACKUP_TOKEN),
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
    res.status(200).json(result);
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
