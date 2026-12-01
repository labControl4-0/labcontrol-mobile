// Status da máquina: o texto da API vira um dos quatro valores das telas.
import { canonicalMachineStatus, normalizeMachineStatus } from "../lib/machineStatus";

describe("normalizeMachineStatus", () => {
  it("aceita o valor em inglês e os rótulos em português, sem diferenciar maiúsculas", () => {
    expect(normalizeMachineStatus("active")).toBe("active");
    expect(normalizeMachineStatus("Ativo")).toBe("active");
    expect(normalizeMachineStatus("ATIVO")).toBe("active");
    expect(normalizeMachineStatus(" Active ")).toBe("active");
    expect(normalizeMachineStatus("Alerta")).toBe("warning");
    expect(normalizeMachineStatus("Atenção")).toBe("warning");
    expect(normalizeMachineStatus("Falha")).toBe("error");
    expect(normalizeMachineStatus("erro")).toBe("error");
    expect(normalizeMachineStatus("Inativo")).toBe("idle");
    expect(normalizeMachineStatus("idle")).toBe("idle");
  });

  it("não inventa status para textos desconhecidos ou vazios", () => {
    expect(normalizeMachineStatus("Manutenção programada")).toBeNull();
    expect(normalizeMachineStatus("")).toBeNull();
    expect(normalizeMachineStatus(null)).toBeNull();
    expect(normalizeMachineStatus(3)).toBeNull();
  });
});

describe("canonicalMachineStatus", () => {
  it("devolve o status conhecido ou o texto original, para a tela mostrar o que veio", () => {
    expect(canonicalMachineStatus("Ativo")).toBe("active");
    expect(canonicalMachineStatus(" Calibrando ")).toBe("Calibrando");
    expect(canonicalMachineStatus("   ")).toBeNull();
    expect(canonicalMachineStatus(undefined)).toBeNull();
  });
});
