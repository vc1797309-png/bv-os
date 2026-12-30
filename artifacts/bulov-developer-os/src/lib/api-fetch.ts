export function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const basePath = import.meta.env.BASE_URL.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const alreadyPrefixed =
    Boolean(basePath) &&
    (normalizedPath === basePath || normalizedPath.startsWith(`${basePath}/`));
  const url = alreadyPrefixed
    ? normalizedPath
    : `${basePath}${normalizedPath}`;

  return fetch(url, {
    ...init,
    credentials: "include",
  });
}
