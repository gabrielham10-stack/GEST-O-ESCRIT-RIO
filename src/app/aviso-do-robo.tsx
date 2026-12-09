import Link from "next/link";
import { type ExecucaoDoRobo, avisoDoRobo } from "@/lib/djen/situacao-robo";
import { supabaseNoServidor } from "@/lib/supabase/servidor";
import { buscarNoDjenAgora } from "./oabs/acoes";

/** Faixa logo abaixo do topo: situação da busca automática no DJEN. Vermelha se algo estiver errado. */
export async function AvisoDoRobo() {
  const supabase = await supabaseNoServidor();
  const [{ data, error }, podeR] = await Promise.all([
    supabase.from("robo_execucoes").select("inicio, fim, situacao, novas, mensagem").order("inicio", { ascending: false }).limit(10),
    supabase.rpc("permissao", { p: "importar" }),
  ]);
  const podeBuscar = podeR.data === true;
  const execucoes: ExecucaoDoRobo[] = data ?? [];
  const aviso = avisoDoRobo(execucoes, new Date(), Boolean(error));
  return (
    <div className={`aviso-robo ${aviso.nivel}`} role={aviso.nivel === "alerta" ? "alert" : "status"}>
      {aviso.nivel === "alerta" && <strong>Atenção: </strong>}
      {aviso.texto}
      {aviso.detalhe && <span className="detalhe"> Detalhe: {aviso.detalhe}</span>}{" "}
      <Link href="/oabs">OABs monitoradas</Link>
      {podeBuscar && (
        <form action={buscarNoDjenAgora} className="buscar-agora">
          <button className="botao secundario pequeno" type="submit">
            Buscar no DJEN agora
          </button>
        </form>
      )}
    </div>
  );
}
