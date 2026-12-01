// Entrega um resumo (/r/<id>) só para quem tem direito a ele.

import { getStore } from "@netlify/blobs";
import { lerSessao, adminLogado, cookieDeSaida } from "../shared/sessao.mjs";
import { lerAluno, podeVerResumo } from "../shared/acesso.mjs";
import { injetarMarcas, paginaMensagem } from "../shared/pagina.mjs";

export default async (req) => {
  const segredo = Netlify.env.get("SESSION_SECRET");
  if (!segredo) return new Response("Falta SESSION_SECRET.", { status: 500 });

  const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/r\//, "").replace(/\/$/, ""));
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return paginaMensagem("Resumo não encontrado", "Esse endereço não existe.", 404);

  const cookie = req.headers.get("cookie");
  const admin = await adminLogado(cookie, segredo);
  const email = await lerSessao(cookie, segredo);

  if (!admin && !email) {
    return new Response(null, { status: 303, headers: { Location: "/acesso/?sessao=expirada", "Set-Cookie": cookieDeSaida() } });
  }

  const meta = await getStore("resumos-meta").get(id, { type: "json" });
  if (!meta) return paginaMensagem("Resumo não encontrado", "Esse resumo não existe ou foi removido.", 404);

  if (!admin) {
    const aluno = await lerAluno(getStore("alunos"), email);
    if (!podeVerResumo(aluno, meta)) {
      return paginaMensagem(
        "Resumo não liberado",
        "Seu acesso não inclui este resumo. Volte à biblioteca para ver o que está disponível para você.",
        403
      );
    }
  }

  const html = await getStore("resumos-html").get(id);
  if (html == null) return paginaMensagem("Resumo indisponível", "Não encontramos o conteúdo deste resumo.", 404);

  const marca = admin && !email ? "Pré-visualização do administrador" : `Licenciado para ${email}`;
  return new Response(injetarMarcas(html, marca), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
};

export const config = { path: "/r/*" };
