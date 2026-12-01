// Máquinas no mapa: origem da coordenada (aparelho > planta), distância e ordenação.
import { haversineDistanceMeters } from "../lib/geo/distance";
import {
  buildMachineGeoView,
  nearestMachine,
  readCoordinates,
  type CatalogMachine,
  type CatalogPlant,
  type PinnedLocation,
} from "../lib/geo/machineGeo";

const HERE = { latitude: -23.5003, longitude: -47.4582 };

const plants: CatalogPlant[] = [
  // Posição da planta vinda da API (Plant.latitude/longitude).
  { id: "p-a", name: "Lab A", latitude: -23.5004, longitude: -47.4583 },
  // Coordenada como texto também é aceita.
  { id: "p-b", name: "Lab B", latitude: "-23.5100", longitude: "-47.4700" },
  // Planta sem posição.
  { id: "p-c", name: "Lab C", latitude: null, longitude: null },
  // Coordenada inválida conta como sem posição; nome vazio cai para o id.
  { id: "p-d", name: "  ", latitude: 999, longitude: 0 },
];

const machines: CatalogMachine[] = [
  { id: "m-1", name: "Prensa", status: "active", plantId: "p-a" },
  { id: "m-7", name: "Agitador", status: "active", plantId: "p-a" },
  // Fixada no aparelho: tem prioridade sobre a posição da planta.
  { id: "m-2", name: "Serra", status: "warning", plantId: "p-a" },
  // Planta sem posição, mas máquina fixada no aparelho.
  { id: "m-3", name: "Torno", status: "error", plantId: "p-c" },
  // Planta sem posição e máquina sem posição.
  { id: "m-4", name: "Estufa", status: "idle", plantId: "p-c" },
  { id: "m-5", name: "  ", status: null, plantId: "p-b" },
  { id: "m-6", name: "Fresa", status: "active", plantId: null },
];

const pinned: PinnedLocation[] = [
  {
    machineId: "m-3",
    machineName: "Torno",
    plantId: "p-c",
    latitude: -23.52,
    longitude: -47.47,
    accuracy: 12,
    capturedAt: "2026-11-16T13:00:00.000Z",
  },
  {
    machineId: "m-2",
    machineName: "Serra",
    plantId: "p-a",
    latitude: -23.5005,
    longitude: -47.4584,
    accuracy: 3,
    capturedAt: "2026-11-16T13:00:00.000Z",
  },
];

describe("readCoordinates", () => {
  it("aceita número ou texto numérico e recusa o resto", () => {
    expect(readCoordinates({ latitude: -23.5, longitude: -47.4 })).toEqual({ latitude: -23.5, longitude: -47.4 });
    expect(readCoordinates({ latitude: "-23.5", longitude: "-47.4" })).toEqual({ latitude: -23.5, longitude: -47.4 });
    expect(readCoordinates({ latitude: "", longitude: "" })).toBeNull();
    expect(readCoordinates({ latitude: "abc", longitude: 1 })).toBeNull();
    expect(readCoordinates({ latitude: 91, longitude: 1 })).toBeNull();
    expect(readCoordinates({ latitude: null, longitude: null })).toBeNull();
    expect(readCoordinates({})).toBeNull();
  });
});

describe("buildMachineGeoView", () => {
  it("separa plantas com e sem posição e conta as máquinas de cada uma", () => {
    const view = buildMachineGeoView({ plants, machines, pinned, here: null });

    expect(view.plants.map((p) => [p.id, p.machineCount])).toEqual([
      ["p-a", 3],
      ["p-b", 1],
    ]);
    expect(view.plants[1]).toMatchObject({ latitude: -23.51, longitude: -47.47 });
    expect(view.unlocatedPlants).toEqual([
      { id: "p-c", name: "Lab C", machineCount: 2 },
      { id: "p-d", name: "p-d", machineCount: 0 },
    ]);
  });

  it("usa aparelho > planta e separa as máquinas sem posição", () => {
    const view = buildMachineGeoView({ plants, machines, pinned, here: null });
    const byId = Object.fromEntries(view.located.map((m) => [m.id, m]));

    expect(byId["m-1"]).toMatchObject({ source: "plant", latitude: -23.5004, longitude: -47.4583, accuracy: null, plantName: "Lab A" });
    expect(byId["m-2"]).toMatchObject({ source: "device", latitude: -23.5005, accuracy: 3 });
    expect(byId["m-3"]).toMatchObject({ source: "device", latitude: -23.52, accuracy: 12, plantName: "Lab C" });
    expect(byId["m-5"]).toMatchObject({ source: "plant", name: "m-5", plantName: "Lab B" });

    expect(view.unlocated).toEqual([
      { id: "m-4", name: "Estufa", plantId: "p-c", plantName: "Lab C" },
      { id: "m-6", name: "Fresa", plantId: null, plantName: null },
    ]);
  });

  it("sem posição atual não calcula distância e ordena por nome", () => {
    const view = buildMachineGeoView({ plants, machines, pinned, here: null });

    expect(view.located.every((m) => m.distanceMeters === null)).toBe(true);
    expect(view.plants.every((p) => p.distanceMeters === null)).toBe(true);
    expect(view.located.map((m) => m.name)).toEqual(["Agitador", "m-5", "Prensa", "Serra", "Torno"]);
    expect(nearestMachine(view)).toBeNull();
  });

  it("ordena máquinas com distância estimada antes das que só têm a posição da planta", () => {
    const view = buildMachineGeoView({ plants, machines, pinned, here: HERE });

    expect(view.located.map((m) => m.id)).toEqual(["m-2", "m-3", "m-7", "m-5", "m-1"]);
    expect(view.located[0].distanceMeters).toBeCloseTo(
      haversineDistanceMeters(HERE, pinned[1]),
      6
    );
    expect(view.located.filter((m) => m.source === "plant").every((m) => m.distanceMeters === null)).toBe(true);
    expect(view.plants.map((p) => p.id)).toEqual(["p-a", "p-b"]);
    expect(view.plants[1].distanceMeters).toBeGreaterThan(1000);
    expect(nearestMachine(view)?.id).toBe("m-2");
  });

  it("não apresenta uma diferença de cerca de 2 m dentro da incerteza do GPS", () => {
    const view = buildMachineGeoView({
      plants,
      machines: [machines[2]],
      pinned,
      here: { ...pinned[1], latitude: pinned[1].latitude + 0.000018, accuracy: 8 },
    });

    expect(view.located[0]).toMatchObject({ source: "device", distanceMeters: null });
    expect(nearestMachine(view)).toBeNull();
  });

  it("normaliza o status da API ('Ativo' -> 'active') para as cores do mapa", () => {
    const view = buildMachineGeoView({
      plants: [{ id: "p-1", name: "Lab", latitude: -23.5, longitude: -47.45 }],
      machines: [
        { id: "m-1", name: "Torno", status: "Ativo", plantId: "p-1" },
        { id: "m-2", name: "Fresa", status: "Calibrando", plantId: "p-1" },
      ],
      pinned: [],
      here: null,
    });
    const byId = Object.fromEntries(view.located.map((m) => [m.id, m.status]));
    expect(byId).toEqual({ "m-1": "active", "m-2": "Calibrando" });
  });

  it("sem plantas nem máquinas devolve tudo vazio", () => {
    expect(buildMachineGeoView({ plants: [], machines: [], pinned: [], here: HERE })).toEqual({
      plants: [],
      unlocatedPlants: [],
      located: [],
      unlocated: [],
    });
  });
});
