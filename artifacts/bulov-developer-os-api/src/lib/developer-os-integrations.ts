import { DeveloperOsServiceError } from "./developer-os-errors";

export async function sendDeveloperOsTelegramMessage(
  text: string,
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function lookupDeveloperOsInn(
  inn: string,
): Promise<{
  configured: boolean;
  companyName?: string;
  inn?: string;
  message?: string;
}> {
  const token = process.env.DADATA_API_KEY;
  if (!token) {
    return {
      configured: false,
      message: "DaData не настроена. Можно заполнить реквизиты вручную.",
    };
  }

  let payload: unknown;
  try {
    const response = await fetch(
      "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party",
      {
        method: "POST",
        headers: {
          authorization: `Token ${token}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ query: inn, count: 1 }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok) {
      throw new DeveloperOsServiceError(
        "DaData не ответила на запрос. Повторите позже.",
        502,
      );
    }
    payload = await response.json();
  } catch (error) {
    if (error instanceof DeveloperOsServiceError) throw error;
    throw new DeveloperOsServiceError(
      "DaData временно недоступна. Повторите позже.",
      502,
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    !("suggestions" in payload) ||
    !Array.isArray(payload.suggestions)
  ) {
    throw new DeveloperOsServiceError(
      "DaData вернула ответ в неожиданном формате.",
      502,
    );
  }

  const first = payload.suggestions[0] as
    | {
        value?: unknown;
        data?: { name?: { full_with_opf?: unknown; short_with_opf?: unknown } };
      }
    | undefined;
  const companyName =
    (typeof first?.data?.name?.full_with_opf === "string" &&
      first.data.name.full_with_opf) ||
    (typeof first?.data?.name?.short_with_opf === "string" &&
      first.data.name.short_with_opf) ||
    (typeof first?.value === "string" && first.value);
  if (!companyName) {
    throw new DeveloperOsServiceError(
      "Организация с таким ИНН не найдена.",
      404,
    );
  }
  return { configured: true, companyName, inn };
}
