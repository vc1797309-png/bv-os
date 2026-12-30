import { DeveloperOsServiceError } from "./developer-os-errors";

export type DeveloperOsAiAction = "assistant" | "brief" | "sales_reply";
export type DeveloperOsAiProvider = "openai" | "deepseek" | "none";

const instructions: Record<DeveloperOsAiAction, string> = {
  assistant:
    "Ты практичный AI-помощник веб-студии в Омске. Отвечай по-русски, структурно и кратко. Отмечай неизвестные сведения, не выдумывай факты, цены, сроки или юридические и налоговые выводы.",
  brief:
    "Составь краткое техническое задание по заявке для веб-разработчика. Отдельно укажи подтверждённые требования, предполагаемый объём, открытые вопросы и критерии приёмки. Не выдумывай бюджет, сроки или требования.",
  sales_reply:
    "Напиши короткий профессиональный ответ клиенту для мессенджера. Используй только факты из контекста, не обещай неподтверждённые сроки или результаты. Если дана ссылка на демо, органично добавь её.",
};

function promptFor(action: DeveloperOsAiAction, context: string): string {
  return [
    instructions[action],
    "",
    "Используй только сведения из запроса ниже. Не включай пароли, токены или вымышленные факты.",
    "",
    "Запрос и контекст:",
    context.trim(),
  ].join("\n");
}

function redactSensitiveContext(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email удалён]")
    .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, "[телефон удалён]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, "Bearer [токен удалён]")
    .replace(/\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,})\b/g, "[токен удалён]")
    .replace(
      /\b(password|пароль|token|токен|secret|секрет|api[_ -]?key)\s*[:=]\s*\S+/gi,
      "$1: [удалено]",
    );
}

export async function generateDeveloperOsAi(
  action: DeveloperOsAiAction,
  context: string,
): Promise<{
  mode: "generated" | "prompt";
  provider: DeveloperOsAiProvider;
  content: string;
}> {
  const safeContext = redactSensitiveContext(context).slice(0, 8000);
  const prompt = promptFor(action, safeContext);
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const deepSeekKey = process.env.DEEPSEEK_API_KEY?.trim();
  const provider: Exclude<DeveloperOsAiProvider, "none"> | null = openAiKey
    ? "openai"
    : deepSeekKey
      ? "deepseek"
      : null;

  if (!provider) {
    return { mode: "prompt", provider: "none", content: prompt };
  }

  const apiKey = provider === "openai" ? openAiKey : deepSeekKey;
  const url =
    provider === "openai"
      ? "https://api.openai.com/v1/chat/completions"
      : "https://api.deepseek.com/chat/completions";
  const model =
    provider === "openai"
      ? process.env.OPENAI_MODEL?.trim() || "gpt-6.1-sol"
      : process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: instructions[action] },
          { role: "user", content: safeContext.trim() },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });

    if (!response.ok) {
      throw new DeveloperOsServiceError(
        `ИИ-провайдер вернул ошибку HTTP ${response.status}.`,
        502,
      );
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new DeveloperOsServiceError(
        "ИИ-провайдер вернул пустой ответ.",
        502,
      );
    }
    return {
      mode: "generated",
      provider,
      content: content.trim().slice(0, 20_000),
    };
  } catch (error) {
    if (error instanceof DeveloperOsServiceError) throw error;
    throw new DeveloperOsServiceError(
      "Не удалось связаться с ИИ-провайдером. Проверьте настройки и попробуйте ещё раз.",
      502,
    );
  }
}
