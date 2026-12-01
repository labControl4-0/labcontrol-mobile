// Junta plantas e máquinas da API com as posições conhecidas e calcula a
// distância até o usuário. Funções puras, testáveis sem tela.
//
// A API guarda a posição geográfica da PLANTA (Plant.latitude/longitude).
// A máquina só tem posX/posY na planta baixa, que não são coordenadas.
//
// De onde vem a coordenada de uma máquina (nesta ordem de prioridade):
//   1. "device": o usuário fixou a posição exata da máquina neste aparelho.
//   2. "plant":  a posição da planta onde a máquina está, vinda da API.
// Sem nenhuma das duas, a máquina fica na lista "sem localização".
//
// A coordenada é do EQUIPAMENTO ou da PLANTA. A posição do técnico ao
// registrar uma ocorrência é outro dado e fica na própria ocorrência.
import { canonicalMachineStatus } from "../machineStatus";
import { haversineDistanceMeters, isValidCoordinates, type Coordinates } from "./distance";

export type LocationSource = "device" | "plant";

export type GeoMachine = Coordinates & {
  id: string;
  name: string;
  model: string | null;
  status: string | null;
  plantId: string | null;
  plantName: string | null;
  sectorId: string | null;
  accuracy: number | null;
  source: LocationSource;
};

export type LocatedMachine = GeoMachine & {
  /** Distância estimada até a máquina. A posição da planta não dá essa medida. */
  distanceMeters: number | null;
};

/** Planta como vem de GET /plants. Campos extras são ignorados. */
export type CatalogPlant = {
  id: string;
  name?: string | null;
  latitude?: unknown;
  longitude?: unknown;
};

/** Máquina como vem de GET /machines/plant/{plantId}. Campos extras são ignorados. */
export type CatalogMachine = {
  id: string;
  name?: string | null;
  model?: string | null;
  status?: string | null;
  plantId?: string | null;
  sectorId?: string | null;
};

/** Posição de máquina fixada no aparelho (tabela machine_locations). */
export type PinnedLocation = Coordinates & {
  machineId: string;
  machineName: string;
  plantId: string | null;
  accuracy: number | null;
  capturedAt: string;
};

export type LocatedPlant = Coordinates & {
  id: string;
  name: string;
  machineCount: number;
  distanceMeters: number | null;
};

export type UnlocatedPlant = {
  id: string;
  name: string;
  machineCount: number;
};

export type UnlocatedMachine = {
  id: string;
  name: string;
  plantId: string | null;
  plantName: string | null;
};

export type MachineGeoView = {
  plants: LocatedPlant[];
  unlocatedPlants: UnlocatedPlant[];
  located: LocatedMachine[];
  unlocated: UnlocatedMachine[];
};

function toNumber(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/** Coordenadas enviadas pela API, se existirem e forem válidas. */
export function readCoordinates(value: { latitude?: unknown; longitude?: unknown }): Coordinates | null {
  const candidate = {
    latitude: toNumber(value.latitude),
    longitude: toNumber(value.longitude),
  };
  return isValidCoordinates(candidate) ? candidate : null;
}

const displayName = (item: { id: string; name?: string | null }) =>
  (item.name && item.name.trim()) || item.id;

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

/** Mais próximo primeiro; empate ou sem posição atual, por nome. */
function byDistanceThenName(
  a: { name: string; distanceMeters: number | null },
  b: { name: string; distanceMeters: number | null }
) {
  if (a.distanceMeters === null && b.distanceMeters !== null) return 1;
  if (b.distanceMeters === null && a.distanceMeters !== null) return -1;
  if (a.distanceMeters !== null && b.distanceMeters !== null && a.distanceMeters !== b.distanceMeters) {
    return a.distanceMeters - b.distanceMeters;
  }
  return byName(a, b);
}

export function buildMachineGeoView(input: {
  plants: CatalogPlant[];
  machines: CatalogMachine[];
  pinned: PinnedLocation[];
  here: (Coordinates & { accuracy?: number | null }) | null;
}): MachineGeoView {
  const distance = (c: Coordinates) => (input.here ? haversineDistanceMeters(input.here, c) : null);
  const pinnedById = new Map(input.pinned.map((p) => [p.machineId, p]));

  const machineCount = new Map<string, number>();
  for (const machine of input.machines) {
    if (machine.plantId) machineCount.set(machine.plantId, (machineCount.get(machine.plantId) ?? 0) + 1);
  }

  const plantById = new Map<string, { name: string; coords: Coordinates | null }>();
  const plants: LocatedPlant[] = [];
  const unlocatedPlants: UnlocatedPlant[] = [];

  for (const plant of input.plants) {
    const name = displayName(plant);
    const coords = readCoordinates(plant);
    const count = machineCount.get(plant.id) ?? 0;
    plantById.set(plant.id, { name, coords });

    if (coords) {
      plants.push({ ...coords, id: plant.id, name, machineCount: count, distanceMeters: distance(coords) });
    } else {
      unlocatedPlants.push({ id: plant.id, name, machineCount: count });
    }
  }

  const located: LocatedMachine[] = [];
  const unlocated: UnlocatedMachine[] = [];

  for (const machine of input.machines) {
    const plant = machine.plantId ? plantById.get(machine.plantId) : undefined;
    const base = {
      id: machine.id,
      name: displayName(machine),
      model: machine.model ?? null,
      status: canonicalMachineStatus(machine.status),
      plantId: machine.plantId ?? null,
      plantName: plant?.name ?? null,
      sectorId: machine.sectorId ?? null,
    };

    const pinned = pinnedById.get(machine.id);
    if (pinned && isValidCoordinates(pinned)) {
      const coords = { latitude: pinned.latitude, longitude: pinned.longitude };
      const measured = distance(coords);
      const uncertainty = (input.here?.accuracy ?? 0) + (pinned.accuracy ?? 0);
      const distanceMeters = measured !== null && measured >= uncertainty ? measured : null;
      located.push({ ...base, ...coords, accuracy: pinned.accuracy, source: "device", distanceMeters });
      continue;
    }

    if (plant?.coords) {
      located.push({ ...base, ...plant.coords, accuracy: null, source: "plant", distanceMeters: null });
      continue;
    }

    unlocated.push({ id: machine.id, name: base.name, plantId: base.plantId, plantName: base.plantName });
  }

  return {
    plants: plants.sort(byDistanceThenName),
    unlocatedPlants: unlocatedPlants.sort(byName),
    located: located.sort(byDistanceThenName),
    unlocated: unlocated.sort(byName),
  };
}

/** Máquina mais próxima do usuário, se houver posição atual. */
export function nearestMachine(view: MachineGeoView): (LocatedMachine & { distanceMeters: number }) | null {
  const first = view.located[0];
  return first && first.distanceMeters !== null ? { ...first, distanceMeters: first.distanceMeters } : null;
}
