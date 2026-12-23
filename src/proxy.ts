import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/env";

// Renova a sessão do Supabase e protege as rotas do painel (/perfil...).
export async function proxy(request: NextRequest) {
  const config = supabaseConfig();
  if (!config) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // getUser valida o token no servidor de autenticação (não confia só no cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const protegida =
    request.nextUrl.pathname.startsWith("/painel") ||
    request.nextUrl.pathname.startsWith("/oportunidades") ||
    request.nextUrl.pathname.startsWith("/perfil") ||
    request.nextUrl.pathname.startsWith("/documentos") ||
    request.nextUrl.pathname.startsWith("/notificacoes") ||
    request.nextUrl.pathname.startsWith("/atualizacoes");

  if (!user && protegida) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/login";
    destino.search = "";
    return NextResponse.redirect(destino);
  }

  return response;
}

export const config = {
  matcher: [
    "/painel/:path*",
    "/oportunidades/:path*",
    "/perfil/:path*",
    "/documentos/:path*",
    "/notificacoes/:path*",
    "/atualizacoes/:path*",
  ],
};
