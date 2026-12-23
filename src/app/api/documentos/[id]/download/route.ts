// Download individual de um documento: repassa o binário oficial (ou a cópia local)
// com o nome correto do arquivo. Requer sessão do painel; a RLS filtra o documento.
import { createClient } from "@/lib/supabase/server";
import { abrirComNome, cabecalhoAnexo } from "@/lib/documentos-servidor";

type LinhaDocumento = {
  sequencial_documento: number;
  titulo: string | null;
  tipo_documento_nome: string | null;
  status: string;
  url_oficial: string | null;
  storage_path: string | null;
};

export async function GET(
  _request: Request,
  contexto: { params: Promise<{ id: string }> },
) {
  const { id } = await contexto.params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return new Response("Faça login para baixar documentos.", { status: 401 });
  }

  const { data, error } = await supabase
    .from("documents")
    .select("sequencial_documento, titulo, tipo_documento_nome, status, url_oficial, storage_path")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return new Response("Não foi possível consultar o documento agora.", { status: 500 });
  }
  if (!data) {
    return new Response("Documento não encontrado.", { status: 404 });
  }

  const doc = data as LinhaDocumento;

  // Ausente ou versão antiga nunca são entregues como se fossem o documento atual.
  if (doc.status === "indisponivel") {
    return new Response("Este documento não está mais disponível na fonte oficial.", { status: 410 });
  }
  if (doc.status === "substituido") {
    return new Response("Este documento foi substituído por uma versão mais nova.", { status: 410 });
  }

  const aberto = await abrirComNome(doc);
  if (!aberto) {
    return new Response("Não foi possível obter o arquivo na fonte oficial agora. Tente novamente.", {
      status: 502,
    });
  }

  return new Response(aberto.stream, {
    headers: {
      "Content-Type": aberto.contentType,
      "Content-Disposition": cabecalhoAnexo(aberto.nome),
      "Cache-Control": "private, no-store",
    },
  });
}
