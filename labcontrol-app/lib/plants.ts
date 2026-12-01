import { apiFetch } from "../services/api";
import type { Plant } from "../types/plant";

export type CreatePlantInput = Pick<
  Plant,
  "name" | "description" | "scale" | "widthUnits" | "heightUnits"
>;

export type PlantLocationInput = { latitude: number; longitude: number };

export async function getPlants(): Promise<Plant[]> {
  return apiFetch("/plants");
}

export async function createPlant(input: CreatePlantInput): Promise<Plant> {
  return apiFetch("/plants", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Grava a posição geográfica da planta (PUT /plants/{id}/location).
 * Só o dono da planta pode gravar; para os outros a API responde 404.
 * Envia apenas latitude e longitude: a precisão da leitura fica no aparelho.
 */
export async function updatePlantLocation(
  plantId: string,
  location: PlantLocationInput
): Promise<Plant> {
  return apiFetch(`/plants/${encodeURIComponent(plantId)}/location`, {
    method: "PUT",
    body: JSON.stringify({ latitude: location.latitude, longitude: location.longitude }),
  });
}
