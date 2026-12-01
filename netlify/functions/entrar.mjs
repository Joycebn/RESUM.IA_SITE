// Passo 2 do login: o link do e-mail abre uma página com um botão "Entrar".
// O código só é gasto quando o botão é apertado (POST). Assim, programas de
// antivírus/e-mail que "abrem" os links sozinhos não gastam o link da pessoa.

import { getStore } from "@netlify/blobs";
import { criarSessao, cookieDeSessao } from "../shared/sessao.mjs";
import { temAcesso } from "../shared/acesso.mjs";
import { consumirLink } from "../shared/link.mjs";
import { escaparHtml, paginaMensagem } from "../shared/pagina.mjs";

const cabecalhos = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export default async (req) => {
  const segredo = Netlify.env.get("SESSION_SECRET");
  if (!segredo) return new Response("Falta SESSION_SECRET.", { status: 500 });

  if (req.method === "GET") {
    const t = new URL(req.url).searchParams.get("t") || "";
    const corpo =
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">` +
      `<title>Entrar · Resum.IA</title></head>` +
      `<body style="font:16px/1.5 system-ui,sans-serif;max-width:420px;margin:18vh auto;padding:0 20px;color:#1f2a2e">` +
      `<h1 style="font:600 26px Georgia,serif">Resum.IA</h1>` +
      `<p>Clique para concluir a entrada.</p>` +
      `<form method="post" action="/api/entrar"><input type="hidden" name="t" value="${escaparHtml(t)}">` +
      `<button type="submit" style="width:100%;padding:13px;font:inherit;font-weight:600;color:#fff;background:#1d5c63;border:0;border-radius:10px;cursor:pointer">Entrar</button></form>` +
      `</body></html>`;
    return new Response(corpo, { headers: cabecalhos });
  }

  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });

  let token = "";
  try {
    token = String((await req.formData()).get("t") || "");
  } catch {
    // corpo inválido
  }

  const email = await consumirLink(getStore("links"), token);
  if (!email || !(await temAcesso(getStore("alunos"), email))) {
    return paginaMensagem(
      "Link inválido ou vencido",
      "Este link já foi usado ou passou de 15 minutos. Volte à tela de entrada e peça um novo.",
      400,
      { href: "/", texto: "Voltar à tela de entrada" }
    );
  }

  const sessao = await criarSessao(email, segredo);
  return new Response(null, {
    status: 303,
    headers: { Location: "/biblioteca/", "Set-Cookie": cookieDeSessao(sessao) },
  });
};

export const config = { path: "/api/entrar" };
