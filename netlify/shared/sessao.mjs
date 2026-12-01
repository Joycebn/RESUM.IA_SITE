// Sessão por cookie assinado. Roda nas Functions (Node) e usa só a Web Crypto padrão.

export const NOME_COOKIE = "sessao_resumos";
export const NOME_COOKIE_ADMIN = "admin_resumos";
export const DIAS_SESSAO = 30;
export const HORAS_SESSAO_ADMIN = 12;
const IDENTIDADE_ADMIN = "__admin__";

const enc = new TextEncoder();

export function normalizarEmail(valor) {
  return String(valor ?? "").trim().toLowerCase();
}

export function emailValido(email) {
  return /^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(email) && email.length <= 254;
}

function paraBase64Url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deBase64UrlParaTexto(str) {
  let b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

async function assinar(segredo, dados) {
  const chave = await crypto.subtle.importKey(
    "raw",
    enc.encode(segredo),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return paraBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", chave, enc.encode(dados))));
}

// Comparação em tempo constante.
export function iguais(a, b) {
  a = String(a ?? "");
  b = String(b ?? "");
  const tamanho = Math.max(a.length, b.length);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < tamanho; i++) {
    diferenca |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diferenca === 0;
}

async function criar(identidade, segredo, milissegundos) {
  const carga = paraBase64Url(
    enc.encode(JSON.stringify({ e: identidade, x: Date.now() + milissegundos }))
  );
  return `${carga}.${await assinar(segredo, carga)}`;
}

async function ler(cabecalhoCookie, segredo, nomeCookie) {
  if (!cabecalhoCookie) return null;
  const par = cabecalhoCookie
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(nomeCookie + "="));
  if (!par) return null;
  const [carga, assinatura] = par.slice(nomeCookie.length + 1).split(".");
  if (!carga || !assinatura) return null;
  if (!iguais(assinatura, await assinar(segredo, carga))) return null;
  try {
    const { e, x } = JSON.parse(deBase64UrlParaTexto(carga));
    if (!e || typeof x !== "number" || x < Date.now()) return null;
    return e;
  } catch {
    return null;
  }
}

// ---- Aluno ----
export const criarSessao = (email, segredo, dias = DIAS_SESSAO) =>
  criar(email, segredo, dias * 86400000);

export const lerSessao = (cookie, segredo) => ler(cookie, segredo, NOME_COOKIE);

export const cookieDeSessao = (token, dias = DIAS_SESSAO) =>
  `${NOME_COOKIE}=${token}; Path=/; Max-Age=${dias * 86400}; HttpOnly; Secure; SameSite=Lax`;

export const cookieDeSaida = () =>
  `${NOME_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

// ---- Administrador (segredo derivado e cookie à parte, SameSite=Strict) ----
const segredoAdmin = (segredo) => segredo + "|admin";

export const criarSessaoAdmin = (segredo, horas = HORAS_SESSAO_ADMIN) =>
  criar(IDENTIDADE_ADMIN, segredoAdmin(segredo), horas * 3600000);

export async function adminLogado(cookie, segredo) {
  return (await ler(cookie, segredoAdmin(segredo), NOME_COOKIE_ADMIN)) === IDENTIDADE_ADMIN;
}

export const cookieDeAdmin = (token, horas = HORAS_SESSAO_ADMIN) =>
  `${NOME_COOKIE_ADMIN}=${token}; Path=/; Max-Age=${horas * 3600}; HttpOnly; Secure; SameSite=Strict`;

export const cookieDeSaidaAdmin = () =>
  `${NOME_COOKIE_ADMIN}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
