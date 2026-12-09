import Link from "next/link";
import { BotaoSair } from "./botao-sair";

/** Barra azul do topo das telas internas, com o menu e o botão Sair. */
export function Topo({ atual }: { atual?: "tarefas" | "quadro" | "semana" }) {
  return (
    <div className="topo">
      <span>
        Painel de Prazos
        <nav className="menu">
          <Link href="/" className={atual === "tarefas" ? "ativo" : undefined}>
            Tarefas
          </Link>
          <Link href="/quadro" className={atual === "quadro" ? "ativo" : undefined}>
            Quadro
          </Link>
          <Link href="/semana" className={atual === "semana" ? "ativo" : undefined}>
            Prazos da semana
          </Link>
        </nav>
      </span>
      <BotaoSair />
    </div>
  );
}
