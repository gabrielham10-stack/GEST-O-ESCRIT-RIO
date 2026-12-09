// Aviso permanente, no topo de todas as telas, sobre a busca automática no DJEN.
// Regra de segurança: na dúvida, o aviso fica vermelho. Um robô parado em silêncio pode fazer perder prazo.

export interface ExecucaoDoRobo {
  inicio: string;
  fim: string | null;
  situacao: "rodando" | "ok" | "erro";
  novas: number;
  mensagem: string;
}

export interface AvisoDoRobo {
  nivel: "ok" | "alerta";
  texto: string;
  /** Detalhe técnico da última falha (sem dados de clientes), quando houver. */
  detalhe: string | null;
}

/** O robô roda às 06:30 e 12:30 (Fortaleza): a maior distância entre buscas é de 18 h. Passou disso com folga, alerta. */
export const HORAS_SEM_BUSCA_PARA_ALERTA = 20;
/** Uma busca normal termina em segundos; "rodando" por mais que isto é tratada como falha. */
export const MINUTOS_PARA_CONSIDERAR_TRAVADO = 15;

const HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function quando(iso: string): string {
  const p = Object.fromEntries(HORA.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}

function horasDesde(iso: string, agora: Date): number {
  return (agora.getTime() - new Date(iso).getTime()) / 3_600_000;
}

/**
 * @param execucoes as mais recentes primeiro (bastam as últimas 10).
 * @param erroAoLer true se não foi possível ler as execuções (também vira alerta).
 */
export function avisoDoRobo(execucoes: readonly ExecucaoDoRobo[], agora: Date, erroAoLer = false): AvisoDoRobo {
  if (erroAoLer) {
    return { nivel: "alerta", texto: "Não foi possível verificar a busca automática no DJEN. Recarregue a página.", detalhe: null };
  }
  const ultima = execucoes[0];
  if (!ultima) {
    return {
      nivel: "alerta",
      texto: "A busca automática no DJEN ainda não rodou. Até rodar, confira as intimações manualmente.",
      detalhe: null,
    };
  }

  const travada = ultima.situacao === "rodando" && horasDesde(ultima.inicio, agora) * 60 > MINUTOS_PARA_CONSIDERAR_TRAVADO;
  if (ultima.situacao === "erro" || travada) {
    return {
      nivel: "alerta",
      texto: `A busca no DJEN de ${quando(ultima.inicio)} ${travada ? "não terminou" : "teve problema"}. Confira as intimações manualmente até normalizar.`,
      detalhe: travada ? "A busca ficou mais de 15 minutos sem terminar." : ultima.mensagem || null,
    };
  }

  if (ultima.situacao === "rodando") {
    return {
      nivel: "ok",
      texto: `Buscando no DJEN agora (começou ${quando(ultima.inicio)}). Atualize a página em instantes para ver o resultado.`,
      detalhe: null,
    };
  }

  const ultimaOk = execucoes.find((e) => e.situacao === "ok");
  if (!ultimaOk) {
    return { nivel: "alerta", texto: "A busca automática no DJEN ainda não terminou nenhuma vez.", detalhe: null };
  }
  if (horasDesde(ultimaOk.inicio, agora) > HORAS_SEM_BUSCA_PARA_ALERTA) {
    return {
      nivel: "alerta",
      texto: `A última busca no DJEN que deu certo foi em ${quando(ultimaOk.inicio)}. O robô pode estar parado: confira as intimações manualmente.`,
      detalhe: null,
    };
  }
  const novas = ultimaOk.novas === 0 ? "nenhuma intimação nova" : ultimaOk.novas === 1 ? "1 intimação nova" : `${ultimaOk.novas} intimações novas`;
  return { nivel: "ok", texto: `Última busca no DJEN: ${quando(ultimaOk.inicio)} — ${novas}.`, detalhe: null };
}
