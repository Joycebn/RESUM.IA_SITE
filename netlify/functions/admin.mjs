// API do painel de administrador (/api/admin/...). Tudo, menos o login,
// exige o cookie de administrador.

import { getStore } from "@netlify/blobs";
import {
  iguais,
  criarSessaoAdmin,
  adminLogado,
  cookieDeAdmin,
  cookieDeSaidaAdmin,
} from "../shared/sessao.mjs";
import { tratarAdmin } from "../shared/admin-api.mjs";
import { estaBloqueado, registrarFalha, limparFalhas, ipDe } from "../shared/seguranca.mjs";

const MAX_TENTATIVAS = 5;

export default async (req, context) => {
  const segredo = Netlify.env.get("SESSION_SECRET");
  const senha = Netlify.env.get("ADMIN_PASSWORD");
  if (!segredo || !senha) {
    return Response.json({ erro: "Faltam SESSION_SECRET ou ADMIN_PASSWORD no Netlify." }, { status: 500 });
  }

  const partes = new URL(req.url).pathname
    .replace(/^\/api\/admin\/?/, "")
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);

  let corpo = null;
  if (!["GET", "HEAD", "DELETE"].includes(req.method)) {
    if (!(req.headers.get("content-type") || "").includes("application/json")) {
      return Response.json({ erro: "Envie JSON." }, { status: 415 });
    }
    try {
      corpo = await req.json();
    } catch {
      return Response.json({ erro: "JSON inválido." }, { status: 400 });
    }
  }

  // --- Entrar ---
  if (partes[0] === "login" && req.method === "POST") {
    const seguranca = getStore("seguranca");
    const chave = "admin:" + ipDe(req, context);
    if (await estaBloqueado(seguranca, chave, MAX_TENTATIVAS)) {
      return Response.json({ erro: "Muitas tentativas. Aguarde 15 minutos." }, { status: 429 });
    }
    if (!iguais(corpo?.senha, senha)) {
      await registrarFalha(seguranca, chave);
      return Response.json({ erro: "Senha incorreta." }, { status: 401 });
    }
    await limparFalhas(seguranca, chave);
    const token = await criarSessaoAdmin(segredo);
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookieDeAdmin(token) } });
  }

  if (partes[0] === "sair" && req.method === "POST") {
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookieDeSaidaAdmin() } });
  }

  // --- Daqui para baixo, só administrador ---
  if (!(await adminLogado(req.headers.get("cookie"), segredo))) {
    return Response.json({ erro: "Sessão de administrador expirada." }, { status: 401 });
  }

  if (partes[0] === "sessao") return Response.json({ ok: true });

  const resultado = await tratarAdmin({
    metodo: req.method,
    partes,
    corpo,
    stores: {
      alunos: getStore("alunos"),
      pacotes: getStore("pacotes"),
      resumosMeta: getStore("resumos-meta"),
      resumosHtml: getStore("resumos-html"),
      capas: getStore("capas"),
    },
  });
  return Response.json(resultado.json, { status: resultado.status });
};

export const config = { path: ["/api/admin", "/api/admin/*"] };
