import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export type DeveloperOsUtmEntry = {
  id: string;
  targetUrl: string;
  url: string;
  campaign: string;
  createdAt: string;
};

export type DeveloperOsAvailability = {
  isAvailable: boolean;
  freeSlots: number;
  nextWindowText: string;
};

export type DeveloperOsBackupStatus = {
  at: string;
  telegram: "success" | "skipped" | "error";
  github: "success" | "skipped" | "error";
  counts: Record<string, number>;
  totalEntities: number;
  error: string | null;
};

export const developerOsSettingsTable = pgTable("developer_os_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json")
    .$type<DeveloperOsAvailability | DeveloperOsBackupStatus>()
    .notNull()
    .default({
      isAvailable: true,
      freeSlots: 2,
      nextWindowText: "Ближайший старт: через 2 дня",
    }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const developerOsProjectsTable = pgTable(
  "developer_os_projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    niche: text("niche").notNull().default(""),
    category: text("category").notNull().default("pet_project"),
    description: text("description"),
    status: text("status").notNull().default("concept"),
    stack: text("stack").array().notNull().default(sql`ARRAY[]::text[]`),
    githubUrl: text("github_url").unique(),
    githubLastCommitAt: timestamp("github_last_commit_at", { withTimezone: true }),
    replitUrl: text("replit_url"),
    liveUrl: text("live_url"),
    adminUrl: text("admin_url"),
    hostingProvider: text("hosting_provider"),
    hostingPaidUntil: date("hosting_paid_until", { mode: "string" }),
    domainPaidUntil: date("domain_paid_until", { mode: "string" }),
    lastHttpStatus: integer("last_http_status"),
    lastResponseMs: integer("last_response_ms"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    aiSystemPrompt: text("ai_system_prompt").notNull().default(""),
    vaultEncrypted: text("vault_encrypted"),
    vaultUpdatedAt: timestamp("vault_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_projects_status_updated_idx").on(
      table.status,
      table.updatedAt,
    ),
    check(
      "developer_os_projects_status_valid_v2",
      sql`${table.status} IN ('concept', 'live_demo', 'prod', 'production', 'mockup', 'in_progress', 'archive')`,
    ),
    check(
      "developer_os_projects_category_valid",
      sql`${table.category} IN ('main_site', 'b2b_crm', 'knowledge_base', 'design_concept', 'pet_project')`,
    ),
    check(
      "developer_os_projects_name_nonempty",
      sql`length(trim(${table.name})) > 0`,
    ),
  ],
);

export const developerOsProjectTasksTable = pgTable(
  "developer_os_project_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => developerOsProjectsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    isDone: boolean("is_done").notNull().default(false),
    dueDate: date("due_date", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_project_tasks_project_due_idx").on(
      table.projectId,
      table.dueDate,
      table.isDone,
    ),
    check(
      "developer_os_project_tasks_title_nonempty",
      sql`length(trim(${table.title})) > 0`,
    ),
  ],
);

export const developerOsDocsTable = pgTable(
  "developer_os_docs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    contentMarkdown: text("content_markdown").notNull().default(""),
    projectId: uuid("project_id").references(
      () => developerOsProjectsTable.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_docs_category_updated_idx").on(
      table.category,
      table.updatedAt,
    ),
    index("developer_os_docs_project_idx").on(table.projectId),
    check(
      "developer_os_docs_category_valid_v2",
      sql`${table.category} IN ('arch', 'architecture', 'tz', 'tz_spec', 'prompt_gemini', 'prompt_deepseek', 'prompt_alisa', 'checklist')`,
    ),
  ],
);

export const developerOsChannelsTable = pgTable(
  "developer_os_channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    profileUrl: text("profile_url"),
    loginPhoneOrEmail: text("login_phone_or_email"),
    adBalance: numeric("ad_balance", { precision: 12, scale: 2 }),
    utmSource: text("utm_source").notNull().default(""),
    status: text("status").notNull().default("unconfigured"),
    notes: text("notes").notNull().default(""),
    utmHistory: jsonb("utm_history")
      .$type<DeveloperOsUtmEntry[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_channels_status_name_idx").on(
      table.status,
      table.name,
    ),
    check(
      "developer_os_channels_type_valid",
      sql`${table.type} IN ('messenger', 'classified', 'social', 'ads', 'analytics')`,
    ),
    check(
      "developer_os_channels_status_valid",
      sql`${table.status} IN ('active', 'paused', 'unconfigured')`,
    ),
    check(
      "developer_os_channels_balance_nonnegative",
      sql`${table.adBalance} IS NULL OR ${table.adBalance} >= 0`,
    ),
  ],
);

export const developerOsDealsTable = pgTable(
  "developer_os_deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientName: text("client_name").notNull(),
    companyName: text("company_name"),
    companyInn: text("company_inn"),
    phoneOrTg: text("phone_or_tg"),
    tariff: text("tariff").notNull(),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    prepayment30: numeric("prepayment_30", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    finalPayment70: numeric("final_payment_70", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    stage: text("stage").notNull().default("lead"),
    channelId: uuid("channel_id").references(
      () => developerOsChannelsTable.id,
      { onDelete: "set null" },
    ),
    projectId: uuid("project_id").references(
      () => developerOsProjectsTable.id,
      { onDelete: "set null" },
    ),
    notes: text("notes").notNull().default(""),
    contractText: text("contract_text").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_deals_stage_updated_idx").on(
      table.stage,
      table.updatedAt,
    ),
    index("developer_os_deals_channel_idx").on(table.channelId),
    check(
      "developer_os_deals_tariff_valid_v2",
      sql`${table.tariff} IN ('landing_9k', 'company_16k', 'catalog_24k', 'portal_30k', 'crm_38k', 'custom')`,
    ),
    check(
      "developer_os_deals_stage_valid_v2",
      sql`${table.stage} IN ('lead', 'call', 'call_estimate', 'contract_30', 'in_work', 'done_70', 'acceptance_70', 'support', 'support_14d', 'closed_won', 'closed_lost')`,
    ),
    check(
      "developer_os_deals_amount_nonnegative",
      sql`${table.totalAmount} >= 0`,
    ),
  ],
);

export const developerOsNotificationEventsTable = pgTable(
  "developer_os_notification_events",
  {
    eventKey: text("event_key").primaryKey(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
);

export const developerOsFinanceTable = pgTable(
  "developer_os_finance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").notNull(),
    category: text("category").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    clientType: text("client_type"),
    taxRate: numeric("tax_rate", { precision: 4, scale: 2 }).notNull().default("0"),
    taxAmount: numeric("tax_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    receiptIssued: boolean("receipt_issued").notNull().default(false),
    dealId: uuid("deal_id").references(() => developerOsDealsTable.id, {
      onDelete: "set null",
    }),
    channelId: uuid("channel_id").references(
      () => developerOsChannelsTable.id,
      { onDelete: "set null" },
    ),
    date: date("date", { mode: "string" }).notNull(),
    description: text("description").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_finance_date_type_idx").on(table.date, table.type),
    index("developer_os_finance_channel_idx").on(table.channelId),
    check(
      "developer_os_finance_type_valid",
      sql`${table.type} IN ('income', 'expense')`,
    ),
    check(
      "developer_os_finance_category_valid",
      sql`${table.category} IN ('client_pay', 'hosting', 'domain', 'ai_api', 'ads', 'other')`,
    ),
    check(
      "developer_os_finance_client_type_valid",
      sql`${table.clientType} IS NULL OR ${table.clientType} IN ('fiz_4', 'yur_6')`,
    ),
    check(
      "developer_os_finance_amounts_valid",
      sql`${table.amount} > 0 AND ${table.taxRate} >= 0 AND ${table.taxAmount} >= 0`,
    ),
  ],
);

export const developerOsContentTable = pgTable(
  "developer_os_content",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    targetChannelId: uuid("target_channel_id").references(
      () => developerOsChannelsTable.id,
      { onDelete: "set null" },
    ),
    stage: text("stage").notNull().default("idea"),
    postText: text("post_text").notNull().default(""),
    publishDate: date("publish_date", { mode: "string" }),
    projectId: uuid("project_id").references(
      () => developerOsProjectsTable.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("developer_os_content_stage_date_idx").on(
      table.stage,
      table.publishDate,
    ),
    check(
      "developer_os_content_stage_valid",
      sql`${table.stage} IN ('idea', 'draft_ai', 'media_ready', 'published')`,
    ),
  ],
);

export const developerOsLoginAttemptsTable = pgTable(
  "developer_os_login_attempts",
  {
    ipHash: text("ip_hash").primaryKey(),
    attempts: integer("attempts").notNull().default(0),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
    }).notNull(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (table) => [
    check(
      "developer_os_login_attempts_nonnegative",
      sql`${table.attempts} >= 0`,
    ),
  ],
);

export const insertDeveloperOsProjectSchema = createInsertSchema(
  developerOsProjectsTable,
).omit({
  id: true,
  vaultEncrypted: true,
  vaultUpdatedAt: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertDeveloperOsProject = z.infer<
  typeof insertDeveloperOsProjectSchema
>;
export type DeveloperOsProject = typeof developerOsProjectsTable.$inferSelect;
export const insertDeveloperOsProjectTaskSchema = createInsertSchema(
  developerOsProjectTasksTable,
).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertDeveloperOsProjectTask = z.infer<
  typeof insertDeveloperOsProjectTaskSchema
>;
export type DeveloperOsProjectTask =
  typeof developerOsProjectTasksTable.$inferSelect;
