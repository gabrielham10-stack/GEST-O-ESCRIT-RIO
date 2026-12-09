import { calcularPrazo } from "@/lib/prazos/calcular";
import { BotaoSair } from "./botao-sair";

// Página provisória: mostra que o sistema está no ar e que o cálculo de prazos funciona.
// As telas do painel (lista, quadro, prazos da semana) entram na Fase 3.
export default function Inicio() {
  const exemplo = calcularPrazo({ disponibilizacao: "2026-12-03", dias: 15, contagem: "uteis" });

  return (
    <>
      <div className="topo">
        Painel de Prazos
        <BotaoSair />
      </div>
      <main className="conteudo">
        <div className="cartao">
          <h1 style={{ marginTop: 0, fontSize: 22 }}>Sistema em construção</h1>
          <p className="mut">
            Fundação pronta: regras do projeto, cálculo de prazos testado e banco de dados com permissões
            e auditoria. As telas do painel são a próxima etapa.
          </p>
        </div>
        <div className="cartao">
          <strong>Exemplo do cálculo</strong>
          <p className="mut" style={{ marginBottom: 0 }}>
            Disponibilizado no DJEN em 03/12/2026, prazo de 15 dias úteis: publicação em {exemplo.publicacao},
            início em {exemplo.inicio}, prazo fatal sugerido em {exemplo.vencimento}.
          </p>
        </div>
      </main>
    </>
  );
}
