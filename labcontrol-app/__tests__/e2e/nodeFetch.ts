// fetch real para os testes E2E.
//
// No jest-expo, o `fetch` global é o do Expo (expo/fetch), que nos testes é só
// um esboço e não faz requisição. Os testes E2E precisam falar com a API de
// verdade, então instalam este fetch mínimo, feito com o módulo http do Node.
// Cobre o que o app usa: método, headers, corpo em texto, AbortSignal,
// status/ok/text()/json().
import http from "http";

type FetchInit = {
  method?: string;
  headers?: unknown;
  body?: unknown;
  signal?: AbortSignal | null;
};

function toHeaderRecord(headers: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (typeof (headers as Headers).forEach === "function" && !Array.isArray(headers)) {
    (headers as Headers).forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const [key, value] of headers as [string, string][]) out[key] = value;
    return out;
  }
  return { ...(headers as Record<string, string>) };
}

export function nodeFetch(url: string | URL, init: FetchInit = {}) {
  return new Promise<{
    ok: boolean;
    status: number;
    text: () => Promise<string>;
    json: () => Promise<unknown>;
  }>((resolve, reject) => {
    const target = new URL(String(url));
    if (target.protocol !== "http:") {
      reject(new Error(`nodeFetch só atende http (recebeu ${target.protocol})`));
      return;
    }
    if (init.signal?.aborted) {
      reject(new Error("Aborted"));
      return;
    }

    const request = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: init.method ?? "GET",
        headers: toHeaderRecord(init.headers),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          const status = response.statusCode ?? 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: async () => text,
            json: async () => JSON.parse(text),
          });
        });
      }
    );

    request.on("error", reject);
    init.signal?.addEventListener("abort", () => {
      request.destroy();
      reject(new Error("Aborted"));
    });

    if (init.body != null) request.write(String(init.body));
    request.end();
  });
}

/** Troca o fetch global (inclusive o getter do Expo) pelo fetch real do Node. */
export function installNodeFetch(): void {
  Object.defineProperty(globalThis, "fetch", {
    value: nodeFetch,
    configurable: true,
    writable: true,
  });
}
