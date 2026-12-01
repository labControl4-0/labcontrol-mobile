export interface Plant {
    id: string;
    userId: string;
    name: string;
    description: string;
    scale: number;
    widthUnits: number;
    heightUnits: number;
    /** Posição geográfica da planta. null enquanto ninguém fixou a posição. */
    latitude?: number | null;
    longitude?: number | null;
    createdAt: string;
    updatedAt: string;
}