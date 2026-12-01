// Login por link enviado ao e-mail: o link vale por 15 minutos e só pode ser usado uma vez.
// Guardamos só o "hash" do código, nunca o código em si.

import { escaparHtml } from "./pagina.mjs";

export const VALIDADE_MS = 15 * 60 * 1000;

export async function hashToken(token) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function novoToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function criarLink(store, email, agora = Date.now()) {
  const token = novoToken();
  await store.setJSON(await hashToken(token), { email, exp: agora + VALIDADE_MS });
  return token;
}

// Devolve o e-mail se o código for válido e o apaga (uso único). Senão, null.
export async function consumirLink(store, token, agora = Date.now()) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const chave = await hashToken(token);
  const r = await store.get(chave, { type: "json" });
  if (!r) return null;
  await store.delete(chave);
  return r.exp >= agora ? r.email : null;
}

export function montarEmail(link, nomeSite = "Resum.IA") {
  const assunto = `Seu link de acesso · ${nomeSite}`;
  const texto =
    `Olá!\n\nPara entrar em ${nomeSite}, abra este link (vale por 15 minutos e só pode ser usado uma vez):\n\n${link}\n\n` +
    `Se você não pediu este acesso, é só ignorar este e-mail.`;
  const html =
    `<div style="font:16px/1.5 system-ui,sans-serif;color:#1f2a2e;max-width:480px">` +
    `<p>Olá!</p><p>Para entrar em <strong>${escaparHtml(nomeSite)}</strong>, clique no botão abaixo. ` +
    `O link vale por 15 minutos e só pode ser usado uma vez.</p>` +
    `<p><a href="${escaparHtml(link)}" style="display:inline-block;padding:12px 22px;background:#1d5c63;color:#fff;` +
    `text-decoration:none;border-radius:8px;font-weight:600">Entrar</a></p>` +
    `<p style="color:#5d6b70;font-size:14px">Se o botão não funcionar, copie e cole este endereço no navegador:<br>` +
    `${escaparHtml(link)}</p>` +
    `<p style="color:#5d6b70;font-size:14px">Se você não pediu este acesso, ignore este e-mail.</p></div>`;
  return { assunto, texto, html };
}

export async function enviarPeloResend({ apiKey, de, para, assunto, texto, html, fetchFn = fetch }) {
  const r = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [para], subject: assunto, text: texto, html }),
  });
  if (!r.ok) {
    const detalhe = await r.text().catch(() => "");
    throw new Error(`Resend respondeu ${r.status}: ${detalhe.slice(0, 300)}`);
  }
}
