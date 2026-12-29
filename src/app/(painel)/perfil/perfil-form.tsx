"use client";

import { useActionState, useState } from "react";
import {
  lerPreferencias,
  MODALIDADES_PNCP,
  ROTULOS_ABRANGENCIA,
  ROTULOS_PRODUTOS_SERVICOS,
  UFS,
  type SearchProfile,
} from "@/lib/perfis";
import { atualizarPerfil, type PerfilState } from "./actions";

const initialState: PerfilState = { status: "idle", message: null };

const inputClass =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 transition focus:border-petrol-600 focus:outline-none focus:ring-4 focus:ring-petrol-100";
const labelClass = "block text-xs font-bold uppercase tracking-[0.12em] text-slate-500";
const hintClass = "mt-1 text-xs text-slate-400";

function listaParaTexto(itens: string[]): string {
  return itens.join("\n");
}

function CampoNumero({
  name,
  label,
  defaultValue,
  placeholder,
  step = "1",
}: {
  name: string;
  label: string;
  defaultValue: number | null;
  placeholder?: string;
  step?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className={labelClass}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="number"
        inputMode="decimal"
        step={step}
        min="0"
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        className={inputClass}
      />
    </div>
  );
}

export function PerfilForm({ perfil }: { perfil: SearchProfile }) {
  const [state, formAction, isPending] = useActionState(atualizarPerfil, initialState);
  const [estados, setEstados] = useState<string[]>(perfil.estados);

  function alternarEstado(uf: string) {
    setEstados((atuais) =>
      atuais.includes(uf) ? atuais.filter((item) => item !== uf) : [...atuais, uf],
    );
  }

  const pesos = perfil.pesos ?? {};
  const preferencias = lerPreferencias(pesos);

  return (
    <form action={formAction} className="space-y-8">
      <input type="hidden" name="id" value={perfil.id} />

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Identificação</legend>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nome" className={labelClass}>
              Nome do perfil
            </label>
            <input
              id="nome"
              name="nome"
              type="text"
              required
              defaultValue={perfil.nome}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="nicho" className={labelClass}>
              Nicho
            </label>
            <input
              id="nicho"
              name="nicho"
              type="text"
              defaultValue={perfil.nicho}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="produtos_servicos" className={labelClass}>
              Oferta
            </label>
            <select
              id="produtos_servicos"
              name="produtos_servicos"
              defaultValue={perfil.produtos_servicos}
              className={inputClass}
            >
              {Object.entries(ROTULOS_PRODUTOS_SERVICOS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="abrangencia" className={labelClass}>
              Abrangência
            </label>
            <select
              id="abrangencia"
              name="abrangencia"
              defaultValue={perfil.abrangencia}
              className={inputClass}
            >
              {Object.entries(ROTULOS_ABRANGENCIA).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="segmentos" className={labelClass}>
              Segmentos
            </label>
            <textarea
              id="segmentos"
              name="segmentos"
              rows={2}
              defaultValue={listaParaTexto(perfil.segmentos)}
              className={inputClass}
            />
            <p className={hintClass}>Um por linha.</p>
          </div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 sm:col-span-2">
            <input
              type="checkbox"
              name="ativo"
              defaultChecked={perfil.ativo}
              className="size-4 rounded border-slate-300 accent-teal-600"
            />
            Perfil ativo para filtragem
          </label>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Preferências de oportunidades</legend>
        <div>
          <p className={labelClass}>Modalidades de interesse</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {MODALIDADES_PNCP.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="modalidades"
                  value={m.id}
                  defaultChecked={preferencias.modalidades.includes(m.id)}
                  className="size-4 rounded border-slate-300 accent-teal-600"
                />
                {m.nome}
              </label>
            ))}
          </div>
          <p className={hintClass}>
            Marque as modalidades que quer ver na central e coletar. Nenhuma marcada = todas. A
            coleta de documentos também segue as modalidades marcadas. Menos modalidades = coleta
            mais rápida e documentos mais cedo.
          </p>
        </div>
        <label className="flex items-center gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            name="somente_com_documentos"
            defaultChecked={preferencias.somente_com_documentos}
            className="size-4 rounded border-slate-300 accent-teal-600"
          />
          Mostrar só oportunidades com documentos do edital
        </label>
        <label className="flex items-center gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            name="excluir_obras_servicos"
            defaultChecked={preferencias.excluir_obras_servicos}
            className="size-4 rounded border-slate-300 accent-teal-600"
          />
          Excluir obras e serviços (recomendado para perfil de produtos)
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Palavras-chave</legend>

        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <label htmlFor="palavras_chave" className={labelClass}>
              Palavras-chave positivas
            </label>
            <textarea
              id="palavras_chave"
              name="palavras_chave"
              rows={9}
              defaultValue={listaParaTexto(perfil.palavras_chave)}
              className={inputClass}
            />
            <p className={hintClass}>Uma por linha (ou separadas por vírgula).</p>
          </div>
          <div>
            <label htmlFor="palavras_negativas" className={labelClass}>
              Palavras-chave negativas
            </label>
            <textarea
              id="palavras_negativas"
              name="palavras_negativas"
              rows={9}
              defaultValue={listaParaTexto(perfil.palavras_negativas)}
              className={inputClass}
            />
            <p className={hintClass}>Uma por linha. Cada ocorrência reduz a pontuação.</p>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Códigos e localidade</legend>

        <div className="grid gap-4 lg:grid-cols-3">
          <div>
            <label htmlFor="cnaes" className={labelClass}>
              CNAEs
            </label>
            <textarea
              id="cnaes"
              name="cnaes"
              rows={2}
              defaultValue={listaParaTexto(perfil.cnaes)}
              placeholder="Vazio — não avaliado"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="catmat" className={labelClass}>
              CATMAT
            </label>
            <textarea
              id="catmat"
              name="catmat"
              rows={2}
              defaultValue={listaParaTexto(perfil.catmat)}
              placeholder="Vazio — não avaliado"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="catser" className={labelClass}>
              CATSER
            </label>
            <textarea
              id="catser"
              name="catser"
              rows={2}
              defaultValue={listaParaTexto(perfil.catser)}
              placeholder="Vazio — não avaliado"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <p className={labelClass}>Estados acompanhados</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {UFS.map((uf) => {
              const marcado = estados.includes(uf);
              return (
                <label
                  key={uf}
                  className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-bold tracking-wide transition-colors ${
                    marcado
                      ? "border-petrol-600 bg-petrol-600 text-white"
                      : "border-slate-300 bg-white text-slate-500 hover:border-petrol-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="estados"
                    value={uf}
                    checked={marcado}
                    onChange={() => alternarEstado(uf)}
                    className="sr-only"
                  />
                  {uf}
                </label>
              );
            })}
          </div>
          <p className={hintClass}>
            {estados.length === 0
              ? "Nenhum estado selecionado — o critério de estado não será avaliado."
              : `${estados.length} estado(s) selecionado(s).`}
          </p>
        </div>

        <div>
          <label htmlFor="municipios" className={labelClass}>
            Municípios
          </label>
          <textarea
            id="municipios"
            name="municipios"
            rows={2}
            defaultValue={listaParaTexto(perfil.municipios)}
            placeholder="Opcional — um por linha"
            className={inputClass}
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Faixa de valor</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
          <CampoNumero
            name="valor_min"
            label="Valor mínimo (R$)"
            defaultValue={perfil.valor_min}
            placeholder="Sem mínimo"
            step="0.01"
          />
          <CampoNumero
            name="valor_max"
            label="Valor máximo (R$)"
            defaultValue={perfil.valor_max}
            placeholder="Sem máximo"
            step="0.01"
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="text-sm font-extrabold text-navy-900">Pesos e limiares</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CampoNumero name="peso_palavras_chave" label="Palavras-chave" defaultValue={pesos.palavras_chave ?? null} />
          <CampoNumero name="peso_contexto_semantico" label="Contexto semântico" defaultValue={pesos.contexto_semantico ?? null} />
          <CampoNumero name="peso_catmat_catser" label="CATMAT / CATSER" defaultValue={pesos.catmat_catser ?? null} />
          <CampoNumero name="peso_cnae" label="CNAE" defaultValue={pesos.cnae ?? null} />
          <CampoNumero name="peso_localidade" label="Estado / município" defaultValue={pesos.localidade ?? null} />
          <CampoNumero name="peso_valor" label="Faixa de valor" defaultValue={pesos.valor ?? null} />
          <CampoNumero name="peso_aderencia" label="Aderência do objeto" defaultValue={pesos.aderencia ?? null} />
          <CampoNumero name="peso_palavra_negativa" label="Penalidade (negativa)" defaultValue={pesos.palavra_negativa ?? null} />
          <CampoNumero name="limiar_a" label="Nível A a partir de" defaultValue={pesos.limiares?.nivel_a ?? null} />
          <CampoNumero name="limiar_b" label="Nível B a partir de" defaultValue={pesos.limiares?.nivel_b ?? null} />
        </div>
        <p className={hintClass}>
          Os pesos positivos são normalizados para 100 na pontuação. Os limiares definem os níveis
          A e B (o nível C fica abaixo do limiar B).
        </p>
      </fieldset>

      {state.message ? (
        <p
          role={state.status === "erro" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${
            state.status === "ok"
              ? "border-teal-200 bg-teal-50 text-teal-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          Última atualização:{" "}
          {new Date(perfil.atualizado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
        </p>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center justify-center rounded-full bg-navy-900 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-navy-900/15 transition-colors hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-petrol-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Salvando..." : "Salvar perfil"}
        </button>
      </div>
    </form>
  );
}
