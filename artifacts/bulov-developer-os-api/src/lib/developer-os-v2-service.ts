import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  clientContactsTable,
  commercialProposalsTable,
  db,
  developerOsDealsTable,
  developerOsDocsTable,
  developerOsFinanceTable,
  developerOsFollowupRemindersTable,
  developerOsProjectsTable,
  developerOsPublicRateLimitsTable,
  projectIncidentsTable,
} from "@workspace/db";
import {
  decryptVault,
  encryptVault,
  hasDeveloperOsEncryptionKey,
} from "./developer-os-auth";
import { DeveloperOsServiceError } from "./developer-os-errors";
import { sendDeveloperOsTelegramMessage } from "./developer-os-integrations";

type ContactRow = typeof clientContactsTable.$inferSelect;
type DealRow = typeof developerOsDealsTable.$inferSelect;
type ProposalRow = typeof commercialProposalsTable.$inferSelect;
type IncidentRow = typeof projectIncidentsTable.$inferSelect;
type ReminderRow = typeof developerOsFollowupRemindersTable.$inferSelect;
type ContactInput = {
  name: string;
  companyName?: string | null;
  inn?: string | null;
  phone?: string | null;
  messengerHandle?: string | null;
  email?: string | null;
  source?: string;
  sourceUrl?: string | null;
  utm?: { source?: string; medium?: string; campaign?: string };
  notes?: string;
};

const completedDealStages = [
  "done_70",
  "acceptance_70",
  "support",
  "support_14d",
  "closed_won",
];

function numeric(value: string | number | null | undefined): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

const developerOsCodeModules = [
  {
    title: "Готовый модуль · Антиспам Honeypot + RateLimit",
    tags: ["безопасность", "формы", "express"],
    contentMarkdown: [
      "# Honeypot и ограничение частоты",
      "",
      "Проверяйте honeypot и лимит на сервере. Не полагайтесь на скрытое поле как на единственную защиту.",
      "",
      "```ts",
      "const attempts = new Map<string, { count: number; resetAt: number }>();",
      "app.post('/api/contact', (req, res, next) => {",
      "  if (typeof req.body.website === 'string' && req.body.website.trim()) {",
      "    res.status(202).json({ accepted: true });",
      "    return;",
      "  }",
      "  const ip = req.ip ?? 'unknown';",
      "  const now = Date.now();",
      "  const current = attempts.get(ip);",
      "  const window = !current || current.resetAt <= now",
      "    ? { count: 0, resetAt: now + 60_000 }",
      "    : current;",
      "  window.count += 1;",
      "  attempts.set(ip, window);",
      "  if (window.count > 5) {",
      "    res.status(429).json({ error: 'Слишком много запросов' });",
      "    return;",
      "  }",
      "  next();",
      "});",
      "```",
      "",
      "В production замените Map на общий Redis/PostgreSQL limiter: память процесса не разделяется между репликами.",
    ].join("\n"),
  },
  {
    title: "Готовый модуль · Уведомление о заявке в Telegram",
    tags: ["telegram", "заявки", "backend"],
    contentMarkdown: [
      "# Серверное уведомление Telegram",
      "",
      "Храните токен и chat ID только в секретах backend-сервиса. Не включайте их в клиентский код и логи.",
      "",
      "```ts",
      "const token = process.env.TELEGRAM_BOT_TOKEN;",
      "const chatId = process.env.TELEGRAM_CHAT_ID;",
      "if (!token || !chatId) throw new Error('Telegram integration is not configured');",
      "const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {",
      "  method: 'POST',",
      "  headers: { 'Content-Type': 'application/json' },",
      "  body: JSON.stringify({ chat_id: chatId, text: `Новая заявка: ${safeName}` }),",
      "  signal: AbortSignal.timeout(8_000),",
      "});",
      "if (!response.ok) throw new Error(`Telegram returned ${response.status}`);",
      "```",
      "",
      "Перед вставкой экранируйте пользовательский ввод или отправляйте текст без parse_mode.",
    ].join("\n"),
  },
  {
    title: "Готовый модуль · Генератор feed.yml для Авито и Яндекса",
    tags: ["feed", "авито", "яндекс"],
    contentMarkdown: [
      "# Генератор XML feed",
      "",
      "Сначала проверьте обязательные поля и экранируйте XML-значения. Подстройте элементы под актуальную схему выбранной площадки.",
      "",
      "```ts",
      "const escapeXml = (value: string) => value.replace(/[<>&\"']/g, (char) => ({",
      "  '<': '&lt;', '>': '&gt;', '&': '&amp;', '\"': '&quot;', \"'\": '&apos;',",
      "}[char]!));",
      "const items = await loadPublishedCatalog();",
      "const body = items.map((item) =>",
      "  `<offer id=\"${escapeXml(item.id)}\"><name>${escapeXml(item.name)}</name>` +",
      "  `<url>${escapeXml(item.url)}</url><price>${Math.round(item.price)}</price></offer>`,",
      ").join('');",
      "const xml = `<?xml version=\"1.0\" encoding=\"UTF-8\"?><offers>${body}</offers>`;",
      "```",
      "",
      "Сверьте формат, кодировку, требования к URL и расписание обновления с документацией площадки.",
    ].join("\n"),
  },
  {
    title: "Готовый модуль · Реквизиты компании по ИНН через DaData",
    tags: ["dadata", "инн", "реквизиты"],
    contentMarkdown: [
      "# Серверный поиск организации по ИНН",
      "",
      "Держите DADATA_API_KEY в серверном секрете. Валидируйте ИНН до запроса и возвращайте только нужные реквизиты.",
      "",
      "```ts",
      "const inn = String(req.body.inn ?? '').trim();",
      "if (!/^\\\\d{10}(\\\\d{2})?$/.test(inn)) {",
      "  res.status(400).json({ error: 'Некорректный ИНН' });",
      "  return;",
      "}",
      "const token = process.env.DADATA_API_KEY;",
      "if (!token) {",
      "  res.status(503).json({ error: 'Поиск реквизитов не настроен' });",
      "  return;",
      "}",
      "const response = await fetch('https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party', {",
      "  method: 'POST',",
      "  headers: { Authorization: `Token ${token}`, 'Content-Type': 'application/json' },",
      "  body: JSON.stringify({ query: inn, count: 1 }),",
      "  signal: AbortSignal.timeout(8_000),",
      "});",
      "```",
      "",
      "Не сохраняйте полный ответ провайдера без необходимости: он может содержать лишние персональные данные.",
    ].join("\n"),
  },
];

export async function ensureDeveloperOsCodeModules(): Promise<void> {
  await db
    .insert(developerOsDocsTable)
    .values(
      developerOsCodeModules.map((module) => ({
        ...module,
        category: "code_module",
        projectId: null,
      })),
    )
    .onConflictDoNothing();
}

function dateOnly(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  throw new DeveloperOsServiceError("Укажите корректную дату.", 400);
}

function canonicalContactValue(value: ContactInput): {
  phone: string | null;
  messengerHandle: string | null;
  email: string | null;
  identityKey: string | null;
} {
  const phone = value.phone?.trim() || null;
  const messengerHandle = value.messengerHandle?.trim() || null;
  const email = value.email?.trim().toLowerCase() || null;
  let identity: string | null = null;

  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (digits.length >= 7) identity = `phone:${digits}`;
  }
  if (!identity && messengerHandle) {
    identity = `handle:${messengerHandle.replace(/^@/, "").toLowerCase()}`;
  }
  if (!identity && email) identity = `email:${email}`;

  return {
    phone,
    messengerHandle,
    email,
    identityKey: identity
      ? createHash("sha256").update(identity).digest("hex")
      : null,
  };
}

export function contactDetailsFromLead(input: {
  clientName: string;
  contact: string;
  preferredMessenger?: string;
  source?: string;
  sourceUrl?: string;
  utm?: { source?: string; medium?: string; campaign?: string };
}): ContactInput {
  const rawContact = input.contact.trim();
  const messenger = input.preferredMessenger?.trim().toLowerCase() ?? "";
  const digits = rawContact.replace(/\D/g, "");
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawContact);
  const isPhone = !looksLikeEmail && digits.length >= 7;
  const utm = Object.fromEntries(
    Object.entries(input.utm ?? {}).filter(
      ([, value]) => typeof value === "string" && value.trim().length > 0,
    ),
  ) as NonNullable<ContactInput["utm"]>;
  const contact: ContactInput = {
    name: input.clientName.trim(),
    source: input.source || "Сайт developer-omsk.ru",
    sourceUrl: input.sourceUrl || null,
    utm,
  };
  if (looksLikeEmail) contact.email = rawContact;
  else if (isPhone) contact.phone = rawContact;
  else contact.messengerHandle = rawContact.startsWith("@")
    ? rawContact
    : messenger
      ? `${messenger}: ${rawContact}`
      : rawContact;
  return contact;
}

export async function upsertDeveloperOsContact(input: ContactInput) {
  const normalized = canonicalContactValue(input);
  const name = input.name.trim();
  if (!name) {
    throw new DeveloperOsServiceError("Укажите имя контакта.", 400);
  }
  const insert = {
    name,
    companyName: input.companyName?.trim() || null,
    inn: input.inn?.trim() || null,
    phone: normalized.phone,
    messengerHandle: normalized.messengerHandle,
    email: normalized.email,
    source: input.source?.trim() || "",
    sourceUrl: input.sourceUrl?.trim() || null,
    utm: input.utm ?? {},
    notes: input.notes?.trim() || "",
    identityKey: normalized.identityKey,
  };
  const update = {
    name,
    companyName: sql`COALESCE(EXCLUDED.company_name, ${clientContactsTable.companyName})`,
    inn: sql`COALESCE(EXCLUDED.inn, ${clientContactsTable.inn})`,
    phone: sql`COALESCE(EXCLUDED.phone, ${clientContactsTable.phone})`,
    messengerHandle: sql`COALESCE(EXCLUDED.messenger_handle, ${clientContactsTable.messengerHandle})`,
    email: sql`COALESCE(EXCLUDED.email, ${clientContactsTable.email})`,
    source: sql`CASE WHEN EXCLUDED.source <> '' THEN EXCLUDED.source ELSE ${clientContactsTable.source} END`,
    sourceUrl: sql`COALESCE(EXCLUDED.source_url, ${clientContactsTable.sourceUrl})`,
    utm: sql`${clientContactsTable.utm} || EXCLUDED.utm`,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(clientContactsTable)
    .values(insert)
    .onConflictDoUpdate({
      target: clientContactsTable.identityKey,
      set: update,
    })
    .returning();
  return row;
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
    totalAmount: numeric(row.totalAmount),
    prepayment30: numeric(row.prepayment30),
    finalPayment70: numeric(row.finalPayment70),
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

function completedAmount(deals: DealRow[]): number {
  return deals
    .filter((deal) => completedDealStages.includes(deal.stage))
    .reduce((sum, deal) => sum + numeric(deal.totalAmount), 0);
}

function mapReminder(row: ReminderRow, clientName: string) {
  return {
    id: row.id,
    contactId: row.contactId,
    dealId: row.dealId,
    title: row.title,
    dueDate: row.dueDate,
    completedAt: row.completedAt?.toISOString() ?? null,
    clientName,
    createdAt: row.createdAt.toISOString(),
  };
}

function contactSummary(
  row: ContactRow,
  deals: DealRow[],
  reminders: ReminderRow[],
) {
  const contactDeals = deals.filter((deal) => deal.contactId === row.id);
  const contactReminders = reminders.filter(
    (reminder) => reminder.contactId === row.id && !reminder.completedAt,
  );
  const lastActivity = contactDeals.reduce<Date | null>((latest, deal) => {
    return !latest || deal.updatedAt > latest ? deal.updatedAt : latest;
  }, row.updatedAt);
  const nextReminder = contactReminders
    .filter((reminder) => Boolean(reminder.dueDate))
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))[0];
  return {
    id: row.id,
    name: row.name,
    companyName: row.companyName,
    inn: row.inn,
    phone: row.phone,
    messengerHandle: row.messengerHandle,
    email: row.email,
    source: row.source,
    sourceUrl: row.sourceUrl,
    utm: row.utm,
    notes: row.notes,
    dealCount: contactDeals.length,
    lifetimeValue: completedAmount(contactDeals),
    lastActivityAt: lastActivity?.toISOString() ?? null,
    nextReminderId: nextReminder?.id ?? null,
    nextReminderAt: nextReminder?.dueDate ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDeveloperOsContacts(input: { q?: string }) {
  const unlinkedDeals = await db
    .select()
    .from(developerOsDealsTable)
    .where(isNull(developerOsDealsTable.contactId));
  for (const deal of unlinkedDeals) {
    const details = deal.phoneOrTg?.trim()
      ? contactDetailsFromLead({
          clientName: deal.clientName,
          contact: deal.phoneOrTg,
          source: "CRM",
        })
      : { name: deal.clientName, source: "CRM" };
    const contact = await upsertDeveloperOsContact({
      ...details,
      companyName: deal.companyName,
      inn: deal.companyInn,
    });
    await db
      .update(developerOsDealsTable)
      .set({ contactId: contact.id })
      .where(
        and(
          eq(developerOsDealsTable.id, deal.id),
          isNull(developerOsDealsTable.contactId),
        ),
      );
  }
  const query = input.q?.trim();
  const filter = query
    ? or(
        ilike(clientContactsTable.name, `%${query}%`),
        ilike(clientContactsTable.companyName, `%${query}%`),
        ilike(clientContactsTable.inn, `%${query}%`),
        ilike(clientContactsTable.phone, `%${query}%`),
        ilike(clientContactsTable.messengerHandle, `%${query}%`),
        ilike(clientContactsTable.email, `%${query}%`),
      )
    : undefined;
  const [contacts, deals, reminders] = await Promise.all([
    db
      .select()
      .from(clientContactsTable)
      .where(filter)
      .orderBy(desc(clientContactsTable.updatedAt)),
    db.select().from(developerOsDealsTable),
    db.select().from(developerOsFollowupRemindersTable),
  ]);
  return contacts.map((row) => contactSummary(row, deals, reminders));
}

export async function createDeveloperOsContact(input: ContactInput) {
  const row = await upsertDeveloperOsContact(input);
  const [deals, reminders] = await Promise.all([
    db.select().from(developerOsDealsTable),
    db.select().from(developerOsFollowupRemindersTable),
  ]);
  return contactSummary(row, deals, reminders);
}

export async function getDeveloperOsContact(contactId: string) {
  const [contact] = await db
    .select()
    .from(clientContactsTable)
    .where(eq(clientContactsTable.id, contactId))
    .limit(1);
  if (!contact) return null;
  const [deals, reminders, allDeals, allReminders] = await Promise.all([
    db
      .select()
      .from(developerOsDealsTable)
      .where(eq(developerOsDealsTable.contactId, contactId))
      .orderBy(desc(developerOsDealsTable.updatedAt)),
    db
      .select()
      .from(developerOsFollowupRemindersTable)
      .where(eq(developerOsFollowupRemindersTable.contactId, contactId))
      .orderBy(asc(developerOsFollowupRemindersTable.dueDate)),
    db.select().from(developerOsDealsTable),
    db.select().from(developerOsFollowupRemindersTable),
  ]);
  return {
    contact: contactSummary(contact, allDeals, allReminders),
    deals: deals.map(mapDeal),
    reminders: reminders.map((reminder) =>
      mapReminder(reminder, contact.name),
    ),
    lifetimeValue: completedAmount(deals),
  };
}

export async function updateDeveloperOsContact(
  contactId: string,
  input: Partial<ContactInput>,
) {
  const [existing] = await db
    .select()
    .from(clientContactsTable)
    .where(eq(clientContactsTable.id, contactId))
    .limit(1);
  if (!existing) return null;

  const merged: ContactInput = {
    name: input.name ?? existing.name,
    companyName: input.companyName === undefined ? existing.companyName : input.companyName,
    inn: input.inn === undefined ? existing.inn : input.inn,
    phone: input.phone === undefined ? existing.phone : input.phone,
    messengerHandle:
      input.messengerHandle === undefined
        ? existing.messengerHandle
        : input.messengerHandle,
    email: input.email === undefined ? existing.email : input.email,
    source: input.source ?? existing.source,
    sourceUrl: input.sourceUrl === undefined ? existing.sourceUrl : input.sourceUrl,
    utm: input.utm ?? existing.utm,
    notes: input.notes ?? existing.notes,
  };
  const normalized = canonicalContactValue(merged);
  if (normalized.identityKey) {
    const [duplicate] = await db
      .select({ id: clientContactsTable.id })
      .from(clientContactsTable)
      .where(
        and(
          eq(clientContactsTable.identityKey, normalized.identityKey),
          sql`${clientContactsTable.id} <> ${contactId}`,
        ),
      )
      .limit(1);
    if (duplicate) {
      throw new DeveloperOsServiceError(
        "Контакт с таким телефоном, мессенджером или email уже есть.",
        409,
      );
    }
  }
  const [row] = await db
    .update(clientContactsTable)
    .set({
      name: merged.name.trim(),
      companyName: merged.companyName?.trim() || null,
      inn: merged.inn?.trim() || null,
      phone: normalized.phone,
      messengerHandle: normalized.messengerHandle,
      email: normalized.email,
      source: merged.source?.trim() || "",
      sourceUrl: merged.sourceUrl?.trim() || null,
      utm: merged.utm ?? {},
      notes: merged.notes?.trim() || "",
      identityKey: normalized.identityKey,
      updatedAt: new Date(),
    })
    .where(eq(clientContactsTable.id, contactId))
    .returning();
  return row ? createDeveloperOsContactSummary(row) : null;
}

async function createDeveloperOsContactSummary(row: ContactRow) {
  const [deals, reminders] = await Promise.all([
    db.select().from(developerOsDealsTable),
    db.select().from(developerOsFollowupRemindersTable),
  ]);
  return contactSummary(row, deals, reminders);
}

export async function createDeveloperOsContactDeal(
  contactId: string,
  input: Record<string, unknown>,
) {
  const [contact] = await db
    .select()
    .from(clientContactsTable)
    .where(eq(clientContactsTable.id, contactId))
    .limit(1);
  if (!contact) return null;
  const tariff = String(input.tariff ?? "custom");
  const totalAmount = Math.max(0, Number(input.totalAmount ?? 0));
  const prepayment = totalAmount > 25_000 ? Math.round(totalAmount * 0.3 * 100) / 100 : 0;
  const [row] = await db
    .insert(developerOsDealsTable)
    .values({
      clientName: String(input.clientName || contact.name),
      companyName: (input.companyName as string | null | undefined) ?? contact.companyName,
      companyInn: (input.companyInn as string | null | undefined) ?? contact.inn,
      phoneOrTg:
        (input.phoneOrTg as string | null | undefined) ??
        contact.phone ??
        contact.messengerHandle,
      tariff,
      totalAmount: totalAmount.toFixed(2),
      prepayment30: prepayment.toFixed(2),
      finalPayment70: (totalAmount - prepayment).toFixed(2),
      stage: String(input.stage ?? "lead"),
      contactId,
      channelId: (input.channelId as string | null | undefined) ?? null,
      projectId: (input.projectId as string | null | undefined) ?? null,
      notes: String(input.notes ?? ""),
      contractText: String(input.contractText ?? ""),
    })
    .returning();
  return mapDeal(row);
}

export async function updateDeveloperOsFollowupReminder(
  reminderId: string,
  input: { completed: boolean; snoozeDays?: number },
) {
  const values = input.snoozeDays
    ? {
        dueDate: datePlusDays(omskToday(), input.snoozeDays),
        completedAt: null,
      }
    : { completedAt: input.completed ? new Date() : null };
  const [row] = await db
    .update(developerOsFollowupRemindersTable)
    .set(values)
    .where(eq(developerOsFollowupRemindersTable.id, reminderId))
    .returning();
  if (!row) return null;
  const [contact] = row.contactId
    ? await db
        .select({ name: clientContactsTable.name })
        .from(clientContactsTable)
        .where(eq(clientContactsTable.id, row.contactId))
        .limit(1)
    : [];
  return mapReminder(row, contact?.name ?? "Контакт");
}

function omskToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Omsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return `${parts.find((part) => part.type === "year")?.value ?? "1970"}-${parts.find((part) => part.type === "month")?.value ?? "01"}-${parts.find((part) => part.type === "day")?.value ?? "01"}`;
}

function monthShift(month: string, amount: number): string {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

function datePlusDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export async function createDeveloperOsFollowupForDeal(dealId: string) {
  const [deal] = await db
    .select()
    .from(developerOsDealsTable)
    .where(eq(developerOsDealsTable.id, dealId))
    .limit(1);
  if (!deal || !completedDealStages.includes(deal.stage)) return;
  let contactId = deal.contactId;
  if (!contactId && deal.phoneOrTg?.trim()) {
    const contact = await upsertDeveloperOsContact({
      ...contactDetailsFromLead({
        clientName: deal.clientName,
        contact: deal.phoneOrTg,
        source: "CRM",
      }),
      companyName: deal.companyName,
      inn: deal.companyInn,
    });
    contactId = contact.id;
    await db
      .update(developerOsDealsTable)
      .set({ contactId })
      .where(eq(developerOsDealsTable.id, deal.id));
  }
  const dueDate = datePlusDays(omskToday(), 30);
  await db
    .insert(developerOsFollowupRemindersTable)
    .values({
      dealId: deal.id,
      contactId,
      title: `Связаться через 30 дней после проекта «${deal.clientName}»`,
      dueDate,
    })
    .onConflictDoNothing({
      target: developerOsFollowupRemindersTable.dealId,
    });
}

function mapItem(item: {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}) {
  return {
    description: item.description,
    quantity: Number(item.quantity),
    unitPrice: Number(item.unitPrice),
    amount: Number(item.amount),
  };
}

function mapProposal(row: ProposalRow) {
  return {
    id: row.id,
    slug: row.slug,
    dealId: row.dealId,
    title: row.title,
    clientName: row.clientName,
    items: row.items.map(mapItem),
    totalAmount: numeric(row.totalAmount),
    prepayPercent: row.prepayPercent as 0 | 30,
    demoUrl: row.demoUrl,
    validUntil: row.validUntil,
    status: row.status as "DRAFT" | "SENT" | "ACCEPTED",
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listDeveloperOsCommercialProposals(dealId: string) {
  const [deal] = await db
    .select({ id: developerOsDealsTable.id })
    .from(developerOsDealsTable)
    .where(eq(developerOsDealsTable.id, dealId))
    .limit(1);
  if (!deal) return null;
  const rows = await db
    .select()
    .from(commercialProposalsTable)
    .where(eq(commercialProposalsTable.dealId, dealId))
    .orderBy(desc(commercialProposalsTable.createdAt));
  return rows.map(mapProposal);
}

export async function createDeveloperOsCommercialProposal(
  dealId: string,
  input: {
    title: string;
    items: Array<{ description: string; quantity: number; unitPrice: number }>;
    prepayPercent: 0 | 30;
    demoUrl?: string;
    validUntil: unknown;
    status?: "DRAFT" | "SENT";
  },
) {
  const [deal] = await db
    .select()
    .from(developerOsDealsTable)
    .where(eq(developerOsDealsTable.id, dealId))
    .limit(1);
  if (!deal) return null;
  const validUntil = dateOnly(input.validUntil);
  if (!validUntil || validUntil <= omskToday()) {
    throw new DeveloperOsServiceError(
      "Срок действия предложения должен быть в будущем.",
      400,
    );
  }
  const items = input.items.map((item) => {
    const amount = Math.round(item.quantity * item.unitPrice * 100) / 100;
    return {
      description: item.description.trim(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount,
    };
  });
  const totalAmount =
    Math.round(items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
  const [row] = await db
    .insert(commercialProposalsTable)
    .values({
      slug: randomBytes(32).toString("base64url"),
      dealId,
      title: input.title.trim(),
      clientName: deal.clientName,
      items,
      totalAmount: totalAmount.toFixed(2),
      prepayPercent: input.prepayPercent,
      demoUrl: input.demoUrl?.trim() || null,
      validUntil,
      status: input.status ?? "SENT",
    })
    .returning();
  return mapProposal(row);
}

function publicProposal(row: ProposalRow) {
  return {
    slug: row.slug,
    title: row.title,
    clientName: row.clientName,
    items: row.items.map(mapItem),
    totalAmount: numeric(row.totalAmount),
    prepayPercent: row.prepayPercent as 0 | 30,
    demoUrl: row.demoUrl,
    validUntil: row.validUntil,
    status: row.status as "DRAFT" | "SENT" | "ACCEPTED",
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    isExpired: row.validUntil < omskToday(),
  };
}

export async function getDeveloperOsPublicProposal(slug: string) {
  const [row] = await db
    .select()
    .from(commercialProposalsTable)
    .where(eq(commercialProposalsTable.slug, slug))
    .limit(1);
  if (!row || row.status === "DRAFT") return null;
  return publicProposal(row);
}

export async function acceptDeveloperOsPublicProposal(slug: string) {
  const result = await db.transaction(async (tx) => {
    const [proposal] = await tx
      .select()
      .from(commercialProposalsTable)
      .where(eq(commercialProposalsTable.slug, slug))
      .limit(1);
    if (!proposal || proposal.status === "DRAFT") return { kind: "missing" as const };
    if (proposal.status === "ACCEPTED") {
      return { kind: "already" as const, proposal };
    }
    if (proposal.validUntil < omskToday()) return { kind: "expired" as const };
    const [updated] = await tx
      .update(commercialProposalsTable)
      .set({ status: "ACCEPTED", acceptedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(commercialProposalsTable.id, proposal.id),
          eq(commercialProposalsTable.status, "SENT"),
        ),
      )
      .returning();
    if (!updated) {
      const [current] = await tx
        .select()
        .from(commercialProposalsTable)
        .where(eq(commercialProposalsTable.id, proposal.id))
        .limit(1);
      return current?.status === "ACCEPTED"
        ? { kind: "already" as const, proposal: current }
        : { kind: "missing" as const };
    }
    await tx
      .update(developerOsDealsTable)
      .set({ stage: "contract_30", updatedAt: new Date() })
      .where(eq(developerOsDealsTable.id, proposal.dealId));
    return { kind: "accepted" as const, proposal: updated };
  });
  if (result.kind === "missing") return null;
  if (result.kind === "expired") {
    throw new DeveloperOsServiceError("Срок действия предложения истёк.", 410);
  }
  const alreadyAccepted = result.kind === "already";
  const telegramNotified = alreadyAccepted
    ? false
    : await sendDeveloperOsTelegramMessage(
        [
          "Клиент принял коммерческое предложение",
          `Клиент: ${result.proposal.clientName}`,
          `Предложение: ${result.proposal.title}`,
          `Сумма: ${numeric(result.proposal.totalAmount).toFixed(2)} ₽`,
          `Сделка переведена на этап договора (${result.proposal.dealId}).`,
        ].join("\n"),
      );
  return {
    accepted: true,
    alreadyAccepted,
    telegramNotified,
  };
}

export async function updateDeveloperOsProjectIncident(
  projectId: string,
  incidentId: string,
  isResolved: boolean,
) {
  const [row] = await db
    .update(projectIncidentsTable)
    .set({
      isResolved,
      resolvedAt: isResolved ? new Date() : null,
    })
    .where(
      and(
        eq(projectIncidentsTable.id, incidentId),
        eq(projectIncidentsTable.projectId, projectId),
        eq(projectIncidentsTable.eventType, "incident"),
      ),
    )
    .returning();
  return row ? mapIncident(row) : null;
}

function mapIncident(row: IncidentRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    eventType: row.eventType as "incident" | "heartbeat",
    level: row.level as "ERROR" | "WARN" | "INFO",
    message: row.message,
    stackTrace: row.stackTrace,
    endpoint: row.endpoint,
    isResolved: row.isResolved,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function telemetryKeyFromEncrypted(value: string | null): string | null {
  if (!value) return null;
  const decoded = decryptVault<{ key?: string }>(value);
  return typeof decoded.key === "string" ? decoded.key : null;
}

function encryptedTelemetryKey(key: string): string {
  if (!hasDeveloperOsEncryptionKey()) {
    throw new DeveloperOsServiceError(
      "Настройте ENCRYPTION_KEY для защищённого хранения ключей мониторинга.",
      503,
    );
  }
  return encryptVault({ key });
}

export async function getDeveloperOsProjectMonitoring(projectId: string) {
  const [project] = await db
    .select()
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .limit(1);
  if (!project) return null;
  const [dealAmount, incidents] = await Promise.all([
    db
      .select({
        amount: sql<string>`coalesce(sum(${developerOsDealsTable.totalAmount}), 0)`,
      })
      .from(developerOsDealsTable)
      .where(eq(developerOsDealsTable.projectId, projectId)),
    db
      .select()
      .from(projectIncidentsTable)
      .where(
        and(
          eq(projectIncidentsTable.projectId, projectId),
          eq(projectIncidentsTable.eventType, "incident"),
        ),
      )
      .orderBy(desc(projectIncidentsTable.createdAt))
      .limit(100),
  ]);
  const linkedDealAmount = numeric(dealAmount[0]?.amount);
  const spentHours = numeric(project.spentHours);
  return {
    projectId: project.id,
    projectName: project.name,
    spentHours,
    linkedDealAmount,
    hourlyRate:
      spentHours > 0
        ? Math.round((linkedDealAmount / spentHours) * 100) / 100
        : null,
    lastDbStatus: project.lastDbStatus as
      | "healthy"
      | "degraded"
      | "down"
      | "unknown"
      | null,
    telemetryLastSeenAt: project.telemetryLastSeenAt?.toISOString() ?? null,
    sslExpiresAt: project.sslExpiresAt,
    domainPaidUntil: project.domainPaidUntil,
    incidents: incidents.map(mapIncident),
  };
}

export async function getDeveloperOsProjectTelemetryKey(projectId: string) {
  const [project] = await db
    .select({
      telemetryKey: developerOsProjectsTable.telemetryKey,
    })
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .limit(1);
  if (!project) return null;
  return { key: telemetryKeyFromEncrypted(project.telemetryKey) };
}

export async function rotateDeveloperOsProjectTelemetryKey(projectId: string) {
  const [project] = await db
    .select({ id: developerOsProjectsTable.id })
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, projectId))
    .limit(1);
  if (!project) return null;
  const key = randomBytes(32).toString("base64url");
  await db
    .update(developerOsProjectsTable)
    .set({
      telemetryKey: encryptedTelemetryKey(key),
      updatedAt: new Date(),
    })
    .where(eq(developerOsProjectsTable.id, projectId));
  return { key };
}

export async function consumeDeveloperOsPublicRateLimit(
  rateKey: string,
  limit: number,
): Promise<boolean> {
  const [row] = await db
    .insert(developerOsPublicRateLimitsTable)
    .values({
      rateKey,
      attempts: 1,
      windowStartedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: developerOsPublicRateLimitsTable.rateKey,
      set: {
        attempts: sql`CASE
          WHEN ${developerOsPublicRateLimitsTable.windowStartedAt} < now() - interval '1 minute'
          THEN 1 ELSE ${developerOsPublicRateLimitsTable.attempts} + 1 END`,
        windowStartedAt: sql`CASE
          WHEN ${developerOsPublicRateLimitsTable.windowStartedAt} < now() - interval '1 minute'
          THEN now() ELSE ${developerOsPublicRateLimitsTable.windowStartedAt} END`,
      },
    })
    .returning({ attempts: developerOsPublicRateLimitsTable.attempts });
  return Boolean(row && row.attempts <= limit);
}

export function websiteLeadRateLimitKey(ip: string, secret: string) {
  return `website:${createHmac("sha256", secret).update(ip).digest("hex")}`;
}

function redactTelemetry(value: string | undefined, maxLength: number): string | null {
  if (!value) return null;
  return value
    .replace(/(bearer\s+)[^\s"'`]+/gi, "$1[redacted]")
    .replace(
      /((?:api[_-]?key|token|password|secret)\s*[:=]\s*)["']?[^,\s"'`]+/gi,
      "$1[redacted]",
    )
    .slice(0, maxLength);
}

export async function reportDeveloperOsProjectTelemetry(
  input: {
    projectId: string;
    eventType: "incident" | "heartbeat";
    level?: "ERROR" | "WARN" | "INFO";
    message: string;
    stackTrace?: string;
    endpoint?: string;
    dbStatus?: "healthy" | "degraded" | "down" | "unknown";
    httpStatus?: number;
    sslExpiresAt?: unknown;
    domainPaidUntil?: unknown;
  },
  providedKey: string,
) {
  if (!hasDeveloperOsEncryptionKey()) {
    throw new DeveloperOsServiceError(
      "Мониторинг не настроен: отсутствует ENCRYPTION_KEY.",
      503,
    );
  }
  const [project] = await db
    .select()
    .from(developerOsProjectsTable)
    .where(eq(developerOsProjectsTable.id, input.projectId))
    .limit(1);
  if (!project) return null;
  const expectedKey = telemetryKeyFromEncrypted(project.telemetryKey);
  if (!expectedKey) {
    throw new DeveloperOsServiceError("Ключ телеметрии не настроен.", 401);
  }
  const provided = Buffer.from(providedKey);
  const expected = Buffer.from(expectedKey);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw new DeveloperOsServiceError("Неверный ключ телеметрии.", 401);
  }
  if (
    !(await consumeDeveloperOsPublicRateLimit(
      `telemetry:${project.id}`,
      60,
    ))
  ) {
    throw new DeveloperOsServiceError(
      "Превышен лимит телеметрии. Повторите позже.",
      429,
    );
  }

  const now = new Date();
  const level = input.level ?? (input.eventType === "incident" ? "ERROR" : "INFO");
  const message = redactTelemetry(input.message, 4000) ?? "Событие без описания";
  const stackTrace = redactTelemetry(input.stackTrace, 12000);
  const endpoint = redactTelemetry(input.endpoint, 500);
  const sslExpiresAt = dateOnly(input.sslExpiresAt);
  const domainPaidUntil = dateOnly(input.domainPaidUntil);

  const incident =
    input.eventType === "incident"
      ? (
          await db
            .insert(projectIncidentsTable)
            .values({
              projectId: project.id,
              eventType: "incident",
              level,
              message,
              stackTrace,
              endpoint,
            })
            .returning()
        )[0]
      : null;
  const projectUpdate: Partial<typeof developerOsProjectsTable.$inferInsert> = {
    telemetryLastSeenAt: now,
    updatedAt: now,
  };
  if (input.dbStatus !== undefined) projectUpdate.lastDbStatus = input.dbStatus;
  if (input.httpStatus !== undefined) {
    projectUpdate.lastHttpStatus = input.httpStatus;
    projectUpdate.lastCheckedAt = now;
  }
  if (input.sslExpiresAt !== undefined) projectUpdate.sslExpiresAt = sslExpiresAt;
  if (input.domainPaidUntil !== undefined) {
    projectUpdate.domainPaidUntil = domainPaidUntil;
  }
  await db
    .update(developerOsProjectsTable)
    .set(projectUpdate)
    .where(eq(developerOsProjectsTable.id, project.id));

  const telegramNotified =
    input.eventType === "incident" && level === "ERROR"
      ? await sendDeveloperOsTelegramMessage(
          [
            `Ошибка в проекте: ${project.name}`,
            message,
            endpoint ? `Endpoint: ${endpoint}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        )
      : false;
  return {
    accepted: true,
    incidentId: incident?.id ?? null,
    telegramNotified,
  };
}

function monthDueDate(month: string): string {
  return `${monthShift(month, 1)}-28`;
}

function taxForRows(
  rows: Array<{ amount: string; taxAmount: string; clientType: string | null }>,
) {
  return rows.reduce(
    (result, row) => {
      const amount = numeric(row.amount);
      result.income += amount;
      const rate =
        row.clientType === "fiz_4"
          ? 0.04
          : row.clientType === "yur_6"
            ? 0.06
            : null;
      result.tax +=
        rate === null
          ? numeric(row.taxAmount)
          : Math.round(amount * rate * 100) / 100;
      return result;
    },
    { income: 0, tax: 0 },
  );
}

export async function getDeveloperOsTaxCalendar() {
  const today = omskToday();
  const currentMonth = today.slice(0, 7);
  const previousMonth = monthShift(currentMonth, -1);
  const previousStart = `${previousMonth}-01`;
  const currentStart = `${currentMonth}-01`;
  const [incomeRows, pendingRows, inWorkDeals] = await Promise.all([
    db
      .select({
        amount: developerOsFinanceTable.amount,
        taxAmount: developerOsFinanceTable.taxAmount,
        clientType: developerOsFinanceTable.clientType,
        date: developerOsFinanceTable.date,
      })
      .from(developerOsFinanceTable)
      .where(
        and(
          eq(developerOsFinanceTable.type, "income"),
          gte(developerOsFinanceTable.date, previousStart),
          lte(developerOsFinanceTable.date, today),
        ),
      ),
    db
      .select({
        amount: developerOsFinanceTable.amount,
      })
      .from(developerOsFinanceTable)
      .where(
        and(
          eq(developerOsFinanceTable.type, "income"),
          eq(developerOsFinanceTable.receiptIssued, false),
        ),
      ),
    db
      .select({ amount: developerOsDealsTable.finalPayment70 })
      .from(developerOsDealsTable)
      .where(eq(developerOsDealsTable.stage, "in_work")),
  ]);
  const currentRows = incomeRows.filter((row) => row.date >= currentStart);
  const previousRows = incomeRows.filter((row) => row.date < currentStart);
  const current = taxForRows(currentRows);
  const previous = taxForRows(previousRows);
  const currentDueDate = monthDueDate(currentMonth);
  const previousDueDate = monthDueDate(previousMonth);
  return {
    currentMonth: {
      month: currentMonth,
      income: Math.round(current.income * 100) / 100,
      tax: Math.round(current.tax * 100) / 100,
      dueDate: currentDueDate,
      isOverdue: current.tax > 0 && currentDueDate < today,
    },
    previousMonth: {
      month: previousMonth,
      income: Math.round(previous.income * 100) / 100,
      tax: Math.round(previous.tax * 100) / 100,
      dueDate: previousDueDate,
      isOverdue: previous.tax > 0 && previousDueDate < today,
    },
    pendingReceiptsCount: pendingRows.length,
    pendingReceiptsAmount:
      Math.round(pendingRows.reduce((sum, row) => sum + numeric(row.amount), 0) * 100) /
      100,
    projectedReceiptsAmount:
      Math.round(
        inWorkDeals.reduce((sum, deal) => sum + numeric(deal.amount), 0) * 100,
      ) / 100,
  };
}

