import { eq, sql } from "drizzle-orm";
import { db, developerOsProjectsTable } from "@workspace/db";
import { ensureDeveloperOsSeed } from "./developer-os-service";

type BaseCatalogEntry = {
  name: string;
  niche: string;
  category: "main_site" | "b2b_crm" | "knowledge_base" | "design_concept";
  description: string;
  status: "prod" | "live_demo" | "mockup";
  stack: readonly string[];
  liveUrl: string | null;
};

// 7 CRM + 5 справочников + 9 концептов = 21; основной developer-omsk.ru — 22-й.
export const developerOsBaseCatalog = [
  {
    name: "developer-omsk.ru",
    niche: "Портфолио веб-разработчика",
    category: "main_site",
    description: "Основной сайт-портфолио и публичная витрина проектов.",
    status: "prod",
    stack: [],
    liveUrl: "https://developer-omsk.ru/",
  },
  {
    name: "ИртышДевелопмент CRM",
    niche: "Недвижимость",
    category: "b2b_crm",
    description:
      "CRM для проектов недвижимости, объектов, бронирований и работы с клиентами.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://irtyshdev-crm-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "AutoCraft 55",
    niche: "Автосервис",
    category: "b2b_crm",
    description:
      "Демо CRM автосервиса для управления заказами, клиентами и работой мастерской.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://autocraft55-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "ОмскСервис Про",
    niche: "Выездные услуги",
    category: "b2b_crm",
    description:
      "CRM сервиса для заявок, расписания выездных специалистов и контроля выполнения работ.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://omsk-service-pro-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "ОмскДоставка 55",
    niche: "Доставка и логистика",
    category: "b2b_crm",
    description:
      "CRM доставки с заказами, маршрутами, курьерами и контролем статусов.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://omsk-delivery-55-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "ОмскСпецТех",
    niche: "Спецтехника и перевозки",
    category: "b2b_crm",
    description:
      "Концепция CRM для заказов спецтехники и перевозок; на портфолио доступен визуальный макет, не живое демо.",
    status: "mockup",
    stack: [],
    liveUrl: null,
  },
  {
    name: "ИртышМебель Про",
    niche: "Мебельное производство",
    category: "b2b_crm",
    description:
      "CRM для мебельного производства: заявки, заказы и рабочий процесс мастерской.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://irtyshmebel-pro-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "DentalFlow",
    niche: "Стоматология",
    category: "b2b_crm",
    description:
      "CRM стоматологической клиники и лаборатории для пациентов, заказов и командной работы.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://dentalflow-euv5muuvnq-ey.a.run.app/",
  },
  {
    name: "Понятный компьютер",
    niche: "Компьютерная грамотность",
    category: "knowledge_base",
    description:
      "Справочник с простыми пошаговыми материалами по компьютерной грамотности.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://ponyatny-computer.netlify.app/",
  },
  {
    name: "Столярная мастерская",
    niche: "Столярное дело",
    category: "knowledge_base",
    description:
      "Учебный справочник для столярной мастерской с материалами для начинающих.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://stolyarnaya-masterskaya.netlify.app/",
  },
  {
    name: "Здоровье в ритме природы",
    niche: "Здоровье и образ жизни",
    category: "knowledge_base",
    description:
      "Справочный сайт о здоровье и привычках с природной тематикой.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://zdorov-snowy.vercel.app/",
  },
  {
    name: "Чистый чертёж",
    niche: "Проектирование и деревообработка",
    category: "knowledge_base",
    description:
      "База знаний, проекты и калькуляторы для деревообработки и проектирования.",
    status: "live_demo",
    stack: [],
    liveUrl: "https://chisty-chertozh-wood-hayp.bolt.host/",
  },
  {
    name: "Основы работы курьером",
    niche: "Обучение курьеров",
    category: "knowledge_base",
    description:
      "Учебный справочник о форматах доставки, маршрутах и первых шагах курьера.",
    status: "live_demo",
    stack: [],
    liveUrl:
      "https://app-01a220a2-8943-7cb2-ab3d-ceea1fcb13a0-storage.website.yandexcloud.net/",
  },
  {
    name: "Пекарня «Хлебный Омск»",
    niche: "Пекарня",
    category: "design_concept",
    description: "Дизайн-концепт сайта пекарни с каталогом хлеба и выпечки.",
    status: "mockup",
    stack: [],
    liveUrl: "http://hleb.chvlad0w.beget.tech/",
  },
  {
    name: "Фотостудия «Люмен»",
    niche: "Фотостудия",
    category: "design_concept",
    description: "Дизайн-концепт сайта фотостудии «Люмен».",
    status: "mockup",
    stack: [],
    liveUrl: "http://fotostudio.developer-omsk.ru",
  },
  {
    name: "Кофейня",
    niche: "Кофейня",
    category: "design_concept",
    description: "Дизайн-концепт сайта кофейни с меню и предложением бронирования.",
    status: "mockup",
    stack: [],
    liveUrl: "http://kofeinya.developer-omsk.ru/",
  },
  {
    name: "Салон красоты",
    niche: "Салон красоты",
    category: "design_concept",
    description: "Дизайн-концепт сайта салона красоты с услугами и записью.",
    status: "mockup",
    stack: [],
    liveUrl: "http://beauty-salon.developer-omsk.ru/",
  },
  {
    name: "Автосервис",
    niche: "Автосервис",
    category: "design_concept",
    description: "Дизайн-концепт сайта автосервиса с перечнем услуг.",
    status: "mockup",
    stack: [],
    liveUrl: "http://autoservice.developer-omsk.ru/",
  },
  {
    name: "Барбершоп «Бритва и ломбард»",
    niche: "Барбершоп",
    category: "design_concept",
    description:
      "Тёмная визуальная концепция барбершопа с услугами и заметной записью.",
    status: "mockup",
    stack: [],
    liveUrl: "http://barbershop.developer-omsk.ru",
  },
  {
    name: "Столярная слобода",
    niche: "Столярное дело",
    category: "design_concept",
    description:
      "Дизайн-концепт сайта столярной мастерской и изделий из дерева.",
    status: "mockup",
    stack: [],
    liveUrl: "http://sloboda.developer-omsk.ru",
  },
  {
    name: "ВелоДвиж Омск",
    niche: "Велоспорт",
    category: "design_concept",
    description:
      "Дизайн-концепт велопроекта с тематическим контентом и предложением присоединиться.",
    status: "mockup",
    stack: [],
    liveUrl: "http://velodvizh.developer-omsk.ru",
  },
  {
    name: "Ремонт квартир «Сибирский Мастер 55»",
    niche: "Ремонт квартир",
    category: "design_concept",
    description:
      "Дизайн-концепт сайта ремонтной компании «Сибирский Мастер 55».",
    status: "mockup",
    stack: [],
    liveUrl: "https://siberian-master-55-euv5muuvnq-ey.a.run.app/",
  },
] as const satisfies readonly BaseCatalogEntry[];

if (
  developerOsBaseCatalog.length !== 22 ||
  developerOsBaseCatalog.filter((item) => item.category === "b2b_crm")
    .length !== 7 ||
  developerOsBaseCatalog.filter((item) => item.category === "knowledge_base")
    .length !== 5 ||
  developerOsBaseCatalog.filter((item) => item.category === "design_concept")
    .length !== 9
) {
  throw new Error("Базовый каталог BV OS должен содержать ровно 22 проекта.");
}

const placeholderDescription =
  "Проект из стартового ТЗ; ссылки и стек можно заполнить.";

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ru-RU");
}

function normalizeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "").toLowerCase() || "/";
    return `${host}${path}`;
  } catch {
    return value.trim().toLowerCase();
  }
}

export async function seedDeveloperOsBaseCatalog(): Promise<{
  total: number;
  inserted: number;
  updated: number;
  unchanged: number;
}> {
  await ensureDeveloperOsSeed();

  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(816432902)`);
    const existing = await tx
      .select({
        id: developerOsProjectsTable.id,
        name: developerOsProjectsTable.name,
        description: developerOsProjectsTable.description,
        stack: developerOsProjectsTable.stack,
        isPublicOnPortfolio: developerOsProjectsTable.isPublicOnPortfolio,
        githubUrl: developerOsProjectsTable.githubUrl,
        replitUrl: developerOsProjectsTable.replitUrl,
        liveUrl: developerOsProjectsTable.liveUrl,
      })
      .from(developerOsProjectsTable);

    const names = new Set(existing.map((project) => normalizeName(project.name)));
    const urls = new Set(
      existing
        .flatMap((project) => [
          project.githubUrl,
          project.replitUrl,
          project.liveUrl,
        ])
        .map(normalizeUrl)
        .filter((value): value is string => Boolean(value)),
    );
    const existingByName = new Map(
      existing.map((project) => [normalizeName(project.name), project]),
    );
    const additions: BaseCatalogEntry[] = [];
    const placeholderUpdates: Array<{
      id: string;
      item: BaseCatalogEntry;
    }> = [];
    let unchanged = 0;

    for (const item of developerOsBaseCatalog) {
      const nameKey = normalizeName(item.name);
      const urlKey = normalizeUrl(item.liveUrl);
      const matchedByName = existingByName.get(nameKey);
      const alreadyExists = names.has(nameKey) || Boolean(urlKey && urls.has(urlKey));

      if (alreadyExists) {
        const isUntouchedStarterRow = Boolean(
          matchedByName &&
            matchedByName.description === placeholderDescription &&
            matchedByName.stack.length === 0 &&
            !matchedByName.githubUrl &&
            !matchedByName.replitUrl &&
            !matchedByName.liveUrl &&
            !matchedByName.isPublicOnPortfolio,
        );

        if (matchedByName && isUntouchedStarterRow) {
          placeholderUpdates.push({ id: matchedByName.id, item });
        } else {
          unchanged += 1;
        }
        continue;
      }

      additions.push(item);
      names.add(nameKey);
      if (urlKey) urls.add(urlKey);
    }

    for (const { id, item } of placeholderUpdates) {
      await tx
        .update(developerOsProjectsTable)
        .set({
          niche: item.niche,
          category: item.category,
          description: item.description,
          status: item.status,
          stack: [...item.stack],
          liveUrl: item.liveUrl,
          updatedAt: new Date(),
        })
        .where(eq(developerOsProjectsTable.id, id));
    }

    const inserted = additions.length
      ? await tx
          .insert(developerOsProjectsTable)
          .values(
            additions.map((item) => ({
              ...item,
              stack: [...item.stack],
              isPublicOnPortfolio: false,
            })),
          )
          .returning({ id: developerOsProjectsTable.id })
      : [];

    return {
      total: developerOsBaseCatalog.length,
      inserted: inserted.length,
      updated: placeholderUpdates.length,
      unchanged:
        developerOsBaseCatalog.length - inserted.length - placeholderUpdates.length,
    };
  });
}
