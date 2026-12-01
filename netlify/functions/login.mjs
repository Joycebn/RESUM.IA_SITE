// Passo 1 do login: a pessoa digita o e-mail e, se tiver acesso, recebe um link.
// A resposta é sempre a mesma ("enviamos se existir"), para ninguém descobrir
// quem é aluno só digitando e-mails.

import { getStore } from "@netlify/blobs";
import { normalizarEmail, emailValido } from "../shared/sessao.mjs";
import { temAcesso } from "../shared/acesso.mjs";
import { estaBloqueado, registrarFalha, ipDe } from "../shared/seguranca.mjs";
import { criarLink, montarEmail, enviarPeloResend } from "../shared/link.mjs";

const MAX_POR_IP = 10; // pedidos de link por IP a cada 15 min
const MAX_POR_EMAIL = 3; // links por e-mail a cada 15 min (evita encher a caixa de alguém)

const voltar = (consulta) => new Response(null, { status: 303, headers: { Location: `/acesso/?${consulta}` } });

export default async (req, context) => {
  if (req.method !== "POST") {
    return new Response("Método não permitido", { status: 405 });
  }

  const chaveResend = Netlify.env.get("RESEND_API_KEY");
  const remetente = Netlify.env.get("RESEND_FROM");
  if (!Netlify.env.get("SESSION_SECRET") || !chaveResend || !remetente) {
    return new Response(
      "Configuração incompleta: faltam SESSION_SECRET, RESEND_API_KEY ou RESEND_FROM no Netlify.",
      { status: 500 }
    );
  }

  let email = "";
  try {
    if ((req.headers.get("content-type") || "").includes("application/json")) {
      email = (await req.json()).email;
    } else {
      email = (await req.formData()).get("email");
    }
  } catch {
    // corpo inválido: segue com e-mail vazio
  }
  email = normalizarEmail(email);

  const seguranca = getStore("seguranca");
  const chaveIp = "link-ip:" + ipDe(req, context);
  if (await estaBloqueado(seguranca, chaveIp, MAX_POR_IP)) return voltar("erro=2");
  await registrarFalha(seguranca, chaveIp); // aqui "falha" só conta pedidos

  if (!emailValido(email)) return voltar("enviado=1");

  const chaveEmail = "link-email:" + email;
  if (await estaBloqueado(seguranca, chaveEmail, MAX_POR_EMAIL)) return voltar("enviado=1");
  await registrarFalha(seguranca, chaveEmail);

  if (!(await temAcesso(getStore("alunos"), email))) return voltar("enviado=1");

  const token = await criarLink(getStore("links"), email);
  const base = (Netlify.env.get("SITE_URL") || new URL(req.url).origin).replace(/\/$/, "");
  const { assunto, texto, html } = montarEmail(`${base}/api/entrar?t=${token}`);

  try {
    await enviarPeloResend({ apiKey: chaveResend, de: remetente, para: email, assunto, texto, html });
  } catch (e) {
    console.error("Falha ao enviar e-mail de acesso:", e.message);
    return voltar("erro=3");
  }
  return voltar("enviado=1");
};

export const config = { path: "/api/login" };
