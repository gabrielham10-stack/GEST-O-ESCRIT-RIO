"use client";

import { useState } from "react";
import { ROTA_ENTRAR } from "@/lib/auth/destino";
import { supabaseNoNavegador } from "@/lib/supabase/navegador";

/** Encerra o login neste navegador e volta para a tela de entrar. */
export function BotaoSair() {
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    try {
      await supabaseNoNavegador().auth.signOut();
    } finally {
      // Mesmo se a internet falhar, recarrega: sem cookie válido, o sistema volta à tela de entrar.
      window.location.assign(ROTA_ENTRAR);
    }
  }

  return (
    <button type="button" className="sair" onClick={sair} disabled={saindo}>
      {saindo ? "Saindo…" : "Sair"}
    </button>
  );
}
