// Entrega a imagem de capa de um resumo (/api/capa/<id>) a quem estiver logado.

import { getStore } from "@netlify/blobs";
import { lerSessao, adminLogado } from "../shared/sessao.mjs";
import { lerAluno, alunoPodeEntrar } from "../shared/acesso.mjs";

export default async (req) => {
  const segredo = Netlify.env.get("SESSION_SECRET");
  if (!segredo) return new Response("Falta SESSION_SECRET.", { status: 500 });

  const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/api\/capa\//, ""));
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return new Response("Não encontrada", { status: 404 });

  const cookie = req.headers.get("cookie");
  const meta = await getStore("resumos-meta").get(id, { type: "json" });
  const publica = meta?.demo === true && meta?.status === "publicado"; // capa de demonstração gratuita
  const admin = publica || (await adminLogado(cookie, segredo));
  if (!admin) {
    const email = await lerSessao(cookie, segredo);
    const aluno = email ? await lerAluno(getStore("alunos"), email) : null;
    if (!alunoPodeEntrar(aluno)) return new Response("Não autorizado", { status: 401 });
  }

  const dado = await getStore("capas").get(id);
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dado || "");
  if (!m) return new Response("Não encontrada", { status: 404 });

  return new Response(Buffer.from(m[2], "base64"), {
    headers: {
      "Content-Type": m[1],
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
};

export const config = { path: "/api/capa/*" };
