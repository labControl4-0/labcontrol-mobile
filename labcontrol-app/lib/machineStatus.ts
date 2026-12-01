// Status da máquina vindo da API.
//
// A API guarda o status como texto livre. As telas trabalham com quatro valores
// ("active", "warning", "error", "idle"), mas o banco pode ter "Ativo", "ATIVO",
// "Active" etc. Aqui o texto vira um desses quatro valores. Aceita o valor em
// inglês e os rótulos em português que o próprio app mostra.
import type { MachineStatus } from "../types/blueprint";

export type { MachineStatus };

const ALIASES: Record<string, MachineStatus> = {
  active: "active",
  ativo: "active",
  ativa: "active",

  warning: "warning",
  alerta: "warning",
  atencao: "warning",

  error: "error",
  erro: "error",
  falha: "error",

  idle: "idle",
  inativo: "idle",
  inativa: "idle",
};

/** Sem acento, sem espaço nas pontas e em minúsculas: " Atenção " -> "atencao". */
function simplify(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Um dos quatro status conhecidos, ou null se o texto não for reconhecido. */
export function normalizeMachineStatus(value: unknown): MachineStatus | null {
  if (typeof value !== "string") return null;
  return ALIASES[simplify(value)] ?? null;
}

/**
 * Status para guardar na tela: o valor conhecido quando reconhecido; senão o
 * texto original (para a tela mostrar o que veio), ou null se vier vazio.
 */
export function canonicalMachineStatus(value: unknown): string | null {
  const known = normalizeMachineStatus(value);
  if (known) return known;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
