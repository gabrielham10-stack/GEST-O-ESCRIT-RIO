import Link from "next/link";
import { BotaoSair } from "./botao-sair";

/** Barra azul do topo das telas internas, com o menu e o botão Sair. */
export function Topo({ atual }: { atual?: "tarefas" | "quadro" | "semana" | "equipe" | "atividades" }) {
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
          <Link href="/equipe" className={atual === "equipe" ? "ativo" : undefined}>
            Equipe
          </Link>
          <Link href="/atividades" className={atual === "atividades" ? "ativo" : undefined}>
            Atividades
          </Link>
        </nav>
      </span>
      <BotaoSair />
    </div>
  );
}
