// O que vai para o mapa Leaflet: pontos, cores, popup seguro e script injetado.
import {
  buildLeafletHtml,
  buildUpdateScript,
  LEAFLET,
  OSM_TILE_URL,
  serializeForScript,
} from "../lib/geo/leafletHtml";
import { buildMachineGeoView } from "../lib/geo/machineGeo";
import {
  buildMapPoints,
  herePoint,
  machinePoint,
  MAP_COLORS,
  occurrencePoint,
  STATUS_COLOR,
  type MapData,
} from "../lib/geo/mapPoints";

const HERE = { latitude: -23.5003, longitude: -47.4582, accuracy: 8 };

describe("pontos do mapa", () => {
  const view = buildMachineGeoView({
    plants: [{ id: "p-1", name: "Lab A", latitude: -23.5, longitude: -47.45 }],
    machines: [
      // Na posição da planta: representada pelo marcador da planta.
      { id: "m-1", name: "Torno", status: "desconhecido", plantId: "p-1" },
      // Fixada no aparelho: tem marcador próprio.
      { id: "m-2", name: "Fresadora", status: "warning", plantId: "p-1" },
    ],
    pinned: [
      {
        machineId: "m-2",
        machineName: "Fresadora",
        plantId: "p-1",
        latitude: -23.501,
        longitude: -47.451,
        accuracy: 5,
        capturedAt: "2026-11-16T13:00:00.000Z",
      },
    ],
    here: HERE,
  });
  const points = buildMapPoints({ here: HERE, plants: view.plants, machines: view.located });

  it("tem um ponto por planta, um por máquina fixada e a posição atual por último (por cima)", () => {
    expect(points.map((p) => p.id)).toEqual(["plant:p-1", "machine:m-2", "me"]);
    expect(points[points.length - 1]).toMatchObject({ kind: "me", color: MAP_COLORS.me });
  });

  it("marca a planta com a contagem de máquinas e a distância", () => {
    const plant = points.find((p) => p.id === "plant:p-1")!;
    expect(plant).toMatchObject({ kind: "plant", color: MAP_COLORS.plant, label: "Lab A" });
    expect(plant.detail).toMatch(/^2 máquinas\n/);
    expect(plant.detail).toMatch(/de você \(linha reta\)/);
    expect(plant.detail).toMatch(/cadastrada na API/);
  });

  it("colore pelo status e usa vermelho para status desconhecido", () => {
    const torno = machinePoint(view.located.find((m) => m.id === "m-1")!);
    expect(torno.color).toBe(MAP_COLORS.machine);
    expect(torno.detail).toMatch(/Posição da planta/);

    const fresadora = points.find((p) => p.id === "machine:m-2")!;
    expect(fresadora.color).toBe(STATUS_COLOR.warning);
    expect(fresadora.kind).toBe("machine");
    expect(fresadora.label).toBe("Fresadora");
    expect(fresadora.detail).toMatch(/de você \(linha reta\)/);
    expect(fresadora.detail).toMatch(/fixada neste aparelho/);
  });

  it("mostra círculo de precisão só quando faz sentido", () => {
    expect(herePoint(HERE).radiusMeters).toBe(8);
    expect(herePoint({ ...HERE, accuracy: null }).radiusMeters).toBeNull();
    expect(herePoint({ ...HERE, accuracy: 5000 }).radiusMeters).toBeNull();
  });

  it("marca a ocorrência em roxo", () => {
    const p = occurrencePoint({ id: "o-1", label: "Ocorrência em Torno", latitude: -23.5, longitude: -47.4, accuracy: 12 });
    expect(p).toMatchObject({ id: "occurrence:o-1", kind: "occurrence", color: MAP_COLORS.occurrence });
    expect(p.detail).toContain("±12 m");
  });
});

describe("script injetado na WebView", () => {
  it("escapa caracteres que poderiam fechar o <script> ou quebrar a string", () => {
    const tricky = `</script><img src=x onerror=alert(1)>&${String.fromCharCode(0x2028, 0x2029)}`;
    const text = serializeForScript({ label: tricky });
    expect(text).not.toMatch(new RegExp("[<>&\u2028\u2029]"));
    expect(JSON.parse(text)).toEqual({ label: tricky });
  });

  it("entrega os dados intactos para window.labcontrolUpdate", () => {
    const data: MapData = {
      points: [herePoint(HERE), occurrencePoint({ id: "o-1", label: 'Nome "estranho" </b>', latitude: 1, longitude: 2, accuracy: null })],
      focus: { latitude: 1, longitude: 2, zoom: 17, key: 3 },
    };
    const received: unknown[] = [];
    const fakeWindow = { labcontrolUpdate: (d: unknown) => received.push(d) };
    const script = buildUpdateScript(data);

    // eslint-disable-next-line no-new-func
    new Function("window", script)(fakeWindow);

    expect(received).toEqual([data]);
    // O injectJavaScript do iOS exige que o script termine com um valor simples.
    expect(script.trim().endsWith("true;")).toBe(true);
  });

  it("não quebra se a página ainda não carregou o Leaflet", () => {
    // eslint-disable-next-line no-new-func
    const run = () => new Function("window", buildUpdateScript({ points: [], focus: null }))({});
    expect(run).not.toThrow();
  });
});

describe("página Leaflet", () => {
  const html = buildLeafletHtml();

  it("carrega o Leaflet fixado com integridade (SRI) e tiles do OpenStreetMap com atribuição", () => {
    expect(html).toContain(`src="${LEAFLET.js}" integrity="${LEAFLET.jsIntegrity}"`);
    expect(html).toContain(`href="${LEAFLET.css}" integrity="${LEAFLET.cssIntegrity}"`);
    expect(html).toContain(OSM_TILE_URL);
    expect(html).toContain("OpenStreetMap</a> contributors");
    expect(html).not.toMatch(/maps\.googleapis|key=/);
  });

  it("monta o popup com textContent, sem innerHTML", () => {
    expect(html).toContain("textContent");
    expect(html).not.toContain("innerHTML");
  });

  it("avisa o app quando carregou e quando falhou", () => {
    expect(html).toContain('send("ready")');
    expect(html).toContain('send("leaflet-error")');
  });
});
