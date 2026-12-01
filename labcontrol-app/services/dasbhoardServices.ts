// Dados do Dashboard: usuários, plantas, máquinas, métricas e eventos da API.
//
// A API devolve cada métrica como uma leitura com nome e valor:
//   GET /machine-metrics/machine/{id} -> [{ id, machineId, name, value, timestamp }]
// O endpoint de IoT grava "temperature" e "vibration". O consumo de energia só
// aparece se algum dispositivo enviar uma métrica com um dos nomes de energia.
import { apiFetch } from "./api";

type User = {
  id: string;
  name?: string;
  email?: string;
};

type Plant = {
  id: string;
  name?: string;
};

type Machine = {
  id: string;
  name?: string;
  plantId?: string;
};

export type MachineMetric = {
  id?: string | number;
  machineId?: string;
  machineName?: string;
  /** Formato da API: nome da grandeza e valor. */
  name?: string;
  value?: number;
  timestamp?: string;
  /** Formato antigo, com um campo por grandeza. Ainda aceito. */
  temperature?: number;
  temp?: number;
  energyConsumption?: number;
  energy?: number;
  power?: number;
  createdAt?: string;
};

export type MachineEvent = {
  id: string;
  machineId?: string;
  eventType?: string;
  message?: string;
  createdAt?: string;
  /** Formato da API: null enquanto o evento está aberto. */
  resolvedAt?: string | null;
  /** Formatos antigos. */
  resolved?: boolean;
  isResolved?: boolean;
};

export type MetricKind = "energy" | "temperature";

/** Última leitura de uma grandeza em uma máquina. */
export type MetricReading = {
  machineId: string;
  machineName: string;
  value: number;
  timestamp: string | null;
};

export type DashboardData = {
  /** Soma da última leitura de energia de cada máquina. */
  totalEnergy: number;
  /** Média da última leitura de temperatura de cada máquina. */
  avgTemp: number;
  registeredUsers: number;
  activeAlerts: number;
  energyReadings: MetricReading[];
  temperatureReadings: MetricReading[];
  metrics: MachineMetric[];
  events: MachineEvent[];
};

const METRIC_NAMES: Record<MetricKind, ReadonlySet<string>> = {
  energy: new Set(["energy", "energyusage", "energyconsumption", "power", "energia", "consumo", "potencia", "potência"]),
  temperature: new Set(["temperature", "temp", "temperatura"]),
};

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Valor da métrica para a grandeza pedida, ou null se a leitura for de outra. */
export function readMetricValue(metric: MachineMetric, kind: MetricKind): number | null {
  if (typeof metric.name === "string" && metric.name.trim() !== "") {
    return METRIC_NAMES[kind].has(metric.name.trim().toLowerCase()) ? finite(metric.value) : null;
  }
  return kind === "energy"
    ? finite(metric.energyConsumption ?? metric.energy ?? metric.power)
    : finite(metric.temperature ?? metric.temp);
}

/**
 * Última leitura da grandeza em cada máquina. Somar todo o histórico daria um
 * consumo maior a cada nova leitura. Sem data, vale a que veio por último.
 */
export function latestReadings(metrics: MachineMetric[], kind: MetricKind): MetricReading[] {
  const latest = new Map<string, MetricReading & { time: number }>();

  for (const metric of metrics) {
    const value = readMetricValue(metric, kind);
    if (value === null) continue;

    const machineId = metric.machineId ?? metric.machineName ?? "?";
    const when = metric.timestamp ?? metric.createdAt ?? null;
    const parsed = when ? Date.parse(when) : NaN;
    const time = Number.isNaN(parsed) ? -Infinity : parsed;

    const current = latest.get(machineId);
    if (!current || time >= current.time) {
      latest.set(machineId, {
        machineId,
        machineName: metric.machineName ?? machineId,
        value,
        timestamp: when,
        time,
      });
    }
  }

  return [...latest.values()].map(({ time: _time, ...reading }) => reading);
}

export function isEventActive(event: MachineEvent): boolean {
  if ("resolvedAt" in event) {
    return event.resolvedAt === null || event.resolvedAt === undefined || event.resolvedAt === "";
  }
  if (typeof event.resolved === "boolean") return !event.resolved;
  if (typeof event.isResolved === "boolean") return !event.isResolved;
  return true;
}

function emptyDashboard(registeredUsers: number): DashboardData {
  return {
    totalEnergy: 0,
    avgTemp: 0,
    registeredUsers,
    activeAlerts: 0,
    energyReadings: [],
    temperatureReadings: [],
    metrics: [],
    events: [],
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const [users, plants] = await Promise.all([
    apiFetch("/users") as Promise<User[]>,
    apiFetch("/plants") as Promise<Plant[]>,
  ]);

  if (!plants.length) return emptyDashboard(users.length);

  const machinesResults = await Promise.all(
    plants.map((plant) =>
      apiFetch(`/machines/plant/${plant.id}`) as Promise<Machine[]>
    )
  );

  const machines = machinesResults.flat() as Machine[];

  if (!machines.length) return emptyDashboard(users.length);

  const metricsResults = await Promise.all(
    machines.map(async (machine) => {
      const metrics = (await apiFetch(
        `/machine-metrics/machine/${machine.id}`
      )) as MachineMetric[];
      return metrics.map((metric) => ({
        ...metric,
        machineId: metric.machineId ?? machine.id,
        machineName: machine.name ?? machine.id,
      }));
    })
  );

  const eventsResults = await Promise.all(
    machines.map((machine) =>
      apiFetch(`/machine-events/machine/${machine.id}`) as Promise<MachineEvent[]>
    )
  );

  const metrics = metricsResults.flat() as MachineMetric[];
  const events = eventsResults.flat() as MachineEvent[];

  const energyReadings = latestReadings(metrics, "energy");
  const temperatureReadings = latestReadings(metrics, "temperature");

  const totalEnergy = energyReadings.reduce((sum, reading) => sum + reading.value, 0);
  const avgTemp =
    temperatureReadings.length > 0
      ? temperatureReadings.reduce((sum, reading) => sum + reading.value, 0) /
        temperatureReadings.length
      : 0;

  return {
    totalEnergy,
    avgTemp,
    registeredUsers: users.length,
    activeAlerts: events.filter(isEventActive).length,
    energyReadings,
    temperatureReadings,
    metrics,
    events,
  };
}
