/**
 * @jest-environment node
 */
// MOB-05: registro do aparelho contra a API real do LabControl (ASP.NET Core +
// Postgres). Usa o código real do app; só o módulo nativo de notificações é
// simulado, com um token SINTÉTICO (o ExpoPushToken real só existe no aparelho).
//
// A API tem POST /api/devices e DELETE /api/devices/{token} (BE-07). O teste
// comprova que o app registra o aparelho com a sessão do usuário e que o
// logout o remove do servidor.
//
// Fica desligado em `npm test`. Variáveis: E2E_API_DLL e E2E_DB_CONNECTION
// (as mesmas de backendSync.e2e.test.ts) e E2E_API_PORT (padrão 5082).
import { spawn, type ChildProcess } from "child_process";
import path from "path";
import { Platform } from "react-native";

import { getAuthSession } from "../../lib/auth";
import { getPushRegistration } from "../../lib/push/pushStore";
import { login } from "../../services/authService";
import { setupPushNotifications, unregisterPushDevice } from "../../services/pushRegistration";
import { resetStorage } from "../testUtils";
import { installNodeFetch } from "./nodeFetch";

// O fetch global do jest-expo não faz requisição; a API aqui é real.
installNodeFetch();

const DLL = process.env.E2E_API_DLL;
const DB = process.env.E2E_DB_CONNECTION;
const PORT = Number(process.env.E2E_API_PORT ?? 5082);
const API = `http://127.0.0.1:${PORT}/api`;
const describeE2E = DLL && DB ? describe : describe.skip;

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, status: "granted", canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: "granted", canAskAgain: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ type: "expo", data: "ExponentPushToken[e2e-sintetico-dotnet]" })),
  scheduleNotificationAsync: jest.fn(),
}));
jest.mock("expo-device", () => ({ isDevice: true }));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: "00000000-0000-4000-8000-00000000e2e0" } } } },
}));

let api: ChildProcess | null = null;
const log: string[] = [];
let lastProbe = "nenhuma tentativa";

async function isUp() {
  try {
    const res = await fetch(`${API}/plants`);
    lastProbe = `GET /plants -> ${res.status}`;
    return res.status === 401;
  } catch (error) {
    lastProbe = `GET /plants falhou: ${String(error)}`;
    return false;
  }
}

describeE2E("E2E: registro do aparelho na API .NET", () => {
  jest.setTimeout(180_000);

  beforeAll(async () => {
    await resetStorage();
    jest.replaceProperty(Platform, "OS", "android");
    process.env.EXPO_PUBLIC_API_URL = API;

    api = spawn("dotnet", [DLL!], {
      cwd: path.dirname(DLL!),
      env: {
        ...process.env,
        ASPNETCORE_URLS: `http://127.0.0.1:${PORT}`,
        ASPNETCORE_ENVIRONMENT: "Development",
        ConnectionStrings__DefaultConnection: DB!,
        Mqtt__Host: "127.0.0.1",
        Mqtt__Port: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    api.stdout?.on("data", (d) => log.push(String(d)));
    api.stderr?.on("data", (d) => log.push(String(d)));

    const deadline = Date.now() + 90_000;
    while (!(await isUp())) {
      if (Date.now() > deadline || api.exitCode !== null) {
        throw new Error(`API não subiu (${lastProbe}).\n${log.slice(-20).join("")}`);
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    const email = `push-e2e-${Date.now()}@example.test`;
    const res = await fetch(`${API}/Auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Usuária Push E2E", email, password: "senha-e2e-123" }),
    });
    expect(res.ok).toBe(true);
    await login({ email, password: "senha-e2e-123" });
  });

  afterAll(async () => {
    if (api && api.exitCode === null) {
      const exited = new Promise((r) => api!.once("exit", r));
      api.kill();
      await exited;
    }
  });

  it("registra o aparelho na API com a sessão do usuário", async () => {
    const result = await setupPushNotifications({ prompt: true });

    expect(result).toEqual({
      status: "registered",
      maskedToken: "ExponentPushToken[e2e-••••tnet]",
      alreadyRegistered: false,
    });
    expect(await getPushRegistration()).toMatchObject({ pushToken: "ExponentPushToken[e2e-sintetico-dotnet]" });
  });

  it("registrar de novo o mesmo aparelho é idempotente (200) e mantém a sessão", async () => {
    const session = await getAuthSession();
    const auth = { Authorization: `Bearer ${session!.token}`, "Content-Type": "application/json" };

    const again = await fetch(`${API}/devices`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ pushToken: "ExponentPushToken[e2e-sintetico-dotnet]", platform: "android" }),
    });
    expect(again.status).toBe(200);
    // A resposta não devolve o token.
    expect(JSON.stringify(await again.json())).not.toContain("e2e-sintetico");

    const invalid = await fetch(`${API}/devices`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ pushToken: "qualquer-coisa", platform: "android" }),
    });
    expect(invalid.status).toBe(400);
  });

  it("logout remove o aparelho no servidor", async () => {
    const session = await getAuthSession();
    await expect(unregisterPushDevice()).resolves.toBeUndefined();
    expect(await getPushRegistration()).toBeNull();

    // Já removido: uma segunda remoção não encontra o aparelho.
    const token = encodeURIComponent("ExponentPushToken[e2e-sintetico-dotnet]");
    const second = await fetch(`${API}/devices/${token}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session!.token}` },
    });
    expect(second.status).toBe(404);
  });
});
