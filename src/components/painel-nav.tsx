"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/painel", rotulo: "Painel" },
  { href: "/oportunidades", rotulo: "Oportunidades" },
  { href: "/documentos", rotulo: "Documentos" },
  { href: "/notificacoes", rotulo: "Notificações" },
  { href: "/perfil", rotulo: "Perfis" },
  { href: "/atualizacoes", rotulo: "Atualizações" },
];

export function PainelNav() {
  const caminho = usePathname();

  return (
    <nav aria-label="Navegação do painel" className="hidden items-center gap-1 sm:flex">
      {ITENS.map((item) => {
        const ativo = caminho === item.href || caminho.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={
              ativo
                ? "rounded-full bg-petrol-50 px-3.5 py-1.5 text-sm font-semibold text-petrol-800"
                : "rounded-full px-3.5 py-1.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
            }
          >
            {item.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
