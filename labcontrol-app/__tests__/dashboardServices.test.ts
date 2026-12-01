import { apiFetch } from "../services/api";
import {
  getDashboardData,
  isEventActive,
  latestReadings,
  readMetricValue,
} from "../services/dasbhoardServices";

jest.mock("../services/api", () => ({
  apiFetch: jest.fn(),
}));

const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

describe("getDashboardData", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("lê as métricas no formato da API ({ name, value }) e usa a última leitura de cada máquina", async () => {
    apiFetchMock.mockImplementation(async (path) => {
      switch (path) {
        case "/users":
          return [{ id: "user-1" }, { id: "user-2" }];
        case "/plants":
          return [{ id: "plant-1", name: "Lab A" }];
        case "/machines/plant/plant-1":
          return [
            { id: "machine-1", name: "Torno" },
            { id: "machine-2", name: "Fresa" },
          ];
        case "/machine-metrics/machine/machine-1":
          return [
            { id: 1, machineId: "machine-1", name: "temperature", value: 22, timestamp: "2026-11-29T10:00:00Z" },
            { id: 2, machineId: "machine-1", name: "vibration", value: 3.2, timestamp: "2026-11-29T10:00:00Z" },
            // Mais recente: é esta que vale.
            { id: 3, machineId: "machine-1", name: "temperature", value: 24, timestamp: "2026-11-29T11:00:00Z" },
            { id: 4, machineId: "machine-1", name: "EnergyUsage", value: 100, timestamp: "2026-11-29T11:00:00Z" },
          ];
        case "/machine-metrics/machine/machine-2":
          return [
            { id: 5, machineId: "machine-2", name: "Temperature", value: 28, timestamp: "2026-11-29T11:00:00Z" },
            { id: 6, machineId: "machine-2", name: "power", value: 50, timestamp: "2026-11-29T11:00:00Z" },
          ];
        case "/machine-events/machine/machine-1":
          return [
            { id: "event-1", machineId: "machine-1", eventType: "ERROR", resolvedAt: null },
            { id: "event-2", machineId: "machine-1", eventType: "WARNING", resolvedAt: "2026-11-29T12:00:00Z" },
          ];
        case "/machine-events/machine/machine-2":
          return [];
        default:
          throw new Error(`Unexpected API path: ${path}`);
      }
    });

    const data = await getDashboardData();

    expect(data).toMatchObject({
      totalEnergy: 150,
      avgTemp: 26,
      registeredUsers: 2,
      activeAlerts: 1,
    });
    expect(data.temperatureReadings).toEqual([
      { machineId: "machine-1", machineName: "Torno", value: 24, timestamp: "2026-11-29T11:00:00Z" },
      { machineId: "machine-2", machineName: "Fresa", value: 28, timestamp: "2026-11-29T11:00:00Z" },
    ]);
    expect(data.energyReadings.map((r) => [r.machineName, r.value])).toEqual([
      ["Torno", 100],
      ["Fresa", 50],
    ]);
  });

  it("aceita o formato antigo, com um campo por grandeza", async () => {
    apiFetchMock.mockImplementation(async (path) => {
      switch (path) {
        case "/users":
          return [{ id: "user-1" }];
        case "/plants":
          return [{ id: "plant-1" }];
        case "/machines/plant/plant-1":
          return [{ id: "machine-1", name: "Torno" }];
        case "/machine-metrics/machine/machine-1":
          // Sem data: vale a que veio por último.
          return [
            { machineId: "machine-1", energyConsumption: 120, temperature: 24 },
            { machineId: "machine-1", energy: 80, temp: 28 },
          ];
        case "/machine-events/machine/machine-1":
          return [
            { id: "event-1", resolved: false },
            { id: "event-2", resolved: true },
          ];
        default:
          throw new Error(`Unexpected API path: ${path}`);
      }
    });

    await expect(getDashboardData()).resolves.toMatchObject({
      totalEnergy: 80,
      avgTemp: 28,
      activeAlerts: 1,
    });
  });

  it("sem plantas devolve o dashboard vazio, com os usuários", async () => {
    apiFetchMock.mockImplementation(async (path) => (path === "/users" ? [{ id: "u" }] : []));

    await expect(getDashboardData()).resolves.toEqual({
      totalEnergy: 0,
      avgTemp: 0,
      registeredUsers: 1,
      activeAlerts: 0,
      energyReadings: [],
      temperatureReadings: [],
      metrics: [],
      events: [],
    });
  });

  it("surfaces API errors instead of replacing failed requests with empty data", async () => {
    apiFetchMock.mockImplementation(async (path) => {
      if (path === "/users") return [];
      if (path === "/plants") return [{ id: "plant-1" }];
      if (path === "/machines/plant/plant-1") {
        throw new Error("Falha ao carregar máquinas");
      }
      throw new Error(`Unexpected API path: ${path}`);
    });

    await expect(getDashboardData()).rejects.toThrow(
      "Falha ao carregar máquinas"
    );
  });
});

describe("readMetricValue", () => {
  it("reconhece os nomes de temperatura e energia, sem diferenciar maiúsculas", () => {
    expect(readMetricValue({ name: "temperature", value: 25 }, "temperature")).toBe(25);
    expect(readMetricValue({ name: " Temperatura ", value: 25 }, "temperature")).toBe(25);
    expect(readMetricValue({ name: "POWER", value: 7 }, "energy")).toBe(7);
    expect(readMetricValue({ name: "consumo", value: 7 }, "energy")).toBe(7);
  });

  it("ignora outras grandezas e valores inválidos", () => {
    expect(readMetricValue({ name: "vibration", value: 3 }, "temperature")).toBeNull();
    expect(readMetricValue({ name: "vibration", value: 3 }, "energy")).toBeNull();
    expect(readMetricValue({ name: "temperature", value: NaN }, "temperature")).toBeNull();
    expect(readMetricValue({ name: "temperature" }, "temperature")).toBeNull();
    expect(readMetricValue({ name: "temperature", value: 25 }, "energy")).toBeNull();
  });
});

describe("latestReadings", () => {
  it("fica com a leitura mais recente de cada máquina, mesmo fora de ordem", () => {
    const readings = latestReadings(
      [
        { machineId: "m1", machineName: "Torno", name: "temperature", value: 30, timestamp: "2026-11-29T12:00:00Z" },
        { machineId: "m1", machineName: "Torno", name: "temperature", value: 20, timestamp: "2026-11-29T09:00:00Z" },
      ],
      "temperature"
    );
    expect(readings).toEqual([
      { machineId: "m1", machineName: "Torno", value: 30, timestamp: "2026-11-29T12:00:00Z" },
    ]);
  });
});

describe("isEventActive", () => {
  it("usa resolvedAt da API: null é aberto, data é resolvido", () => {
    expect(isEventActive({ id: "1", resolvedAt: null })).toBe(true);
    expect(isEventActive({ id: "2", resolvedAt: "2026-11-29T12:00:00Z" })).toBe(false);
  });

  it("mantém os formatos antigos e, sem informação, considera aberto", () => {
    expect(isEventActive({ id: "3", resolved: true })).toBe(false);
    expect(isEventActive({ id: "4", isResolved: false })).toBe(true);
    expect(isEventActive({ id: "5" })).toBe(true);
  });
});
