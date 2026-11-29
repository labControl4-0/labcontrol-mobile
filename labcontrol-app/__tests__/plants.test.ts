import { apiFetch } from "../services/api";
import { createPlant, updatePlantLocation } from "../lib/plants";

jest.mock("../services/api", () => ({
  apiFetch: jest.fn(),
}));

const apiFetchMock = apiFetch as jest.MockedFunction<typeof apiFetch>;

describe("createPlant", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("sends the plant creation DTO to the API", async () => {
    const input = {
      name: "Laboratório de automação",
      description: "Área de testes",
      scale: 1,
      widthUnits: 100,
      heightUnits: 80,
    };
    apiFetchMock.mockResolvedValue({ id: "plant-1", ...input });

    await createPlant(input);

    expect(apiFetchMock).toHaveBeenCalledWith("/plants", {
      method: "POST",
      body: JSON.stringify(input),
    });
  });
});

describe("updatePlantLocation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("envia só latitude e longitude para PUT /plants/{id}/location", async () => {
    apiFetchMock.mockResolvedValue({ id: "plant-1", latitude: -23.5, longitude: -47.45 });

    // Campos extras (como a precisão) não saem do aparelho.
    const location = { latitude: -23.5, longitude: -47.45, accuracy: 8 } as {
      latitude: number;
      longitude: number;
    };
    const result = await updatePlantLocation("plant-1", location);

    expect(apiFetchMock).toHaveBeenCalledWith("/plants/plant-1/location", {
      method: "PUT",
      body: JSON.stringify({ latitude: -23.5, longitude: -47.45 }),
    });
    expect(result).toMatchObject({ latitude: -23.5, longitude: -47.45 });
  });

  it("codifica o id na URL", async () => {
    apiFetchMock.mockResolvedValue({});
    await updatePlantLocation("a/b", { latitude: 0, longitude: 0 });
    expect(apiFetchMock.mock.calls[0][0]).toBe("/plants/a%2Fb/location");
  });

  it("propaga o erro da API (ex.: 404 para quem não é dono)", async () => {
    apiFetchMock.mockRejectedValue(new Error("Not Found"));
    await expect(updatePlantLocation("plant-1", { latitude: 0, longitude: 0 })).rejects.toThrow("Not Found");
  });
});
