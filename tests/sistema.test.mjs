import test from "node:test";
import assert from "node:assert/strict";
import {
  criarSessao, lerSessao, cookieDeSessao, NOME_COOKIE,
  criarSessaoAdmin, adminLogado, NOME_COOKIE_ADMIN,
} from "../netlify/shared/sessao.mjs";
import {
  temAcesso, tratarWebhookHotmart, lerAluno, podeVerResumo, definirBloqueio,
} from "../netlify/shared/acesso.mjs";
import { montarCatalogo } from "../netlify/shared/biblioteca.mjs";
import { tratarAdmin, fazerSlug } from "../netlify/shared/admin-api.mjs";
import { estaBloqueado, registrarFalha } from "../netlify/shared/seguranca.mjs";
import { injetarMarcas } from "../netlify/shared/pagina.mjs";

// "store" falso, igual ao do Netlify Blobs, só na memória.
function storeFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k, op) { const v = dados.get(k); if (v === undefined) return null; return op?.type === "json" ? JSON.parse(v) : v; },
    async set(k, v) { dados.set(k, String(v)); },
    async setJSON(k, v) { dados.set(k, JSON.stringify(v)); },
    async delete(k) { dados.delete(k); },
    async list() { return { blobs: [...dados.keys()].map((key) => ({ key })) }; },
  };
}
const novosStores = () => ({ alunos: storeFalso(), pacotes: storeFalso(), resumosMeta: storeFalso(), resumosHtml: storeFalso(), capas: storeFalso() });
const adm = (stores, metodo, caminho, corpo) =>
  tratarAdmin({ metodo, partes: caminho.split("/").filter(Boolean), corpo, stores });

const env = { hottok: "segredo123" };
const aviso = (evento, produto = 111, transacao = "HP1") => ({
  event: evento,
  data: { product: { id: produto }, buyer: { email: "Aluna@Email.com " }, purchase: { transaction: transacao } },
});
const hook = (store, corpo, tok = "segredo123", e = env) =>
  tratarWebhookHotmart({ store, hottokRecebido: tok, corpo, env: e });

// ---------- Webhook ----------
test("compra aprovada libera só o pacote do produto comprado", async () => {
  const store = storeFalso();
  assert.equal((await hook(store, aviso("PURCHASE_APPROVED", 111))).status, 200);
  const a = await lerAluno(store, "aluna@email.com");
  assert.deepEqual(Object.keys(a.pacotes), ["111"]);
  assert.equal(await temAcesso(store, "aluna@email.com"), true);
});

test("hottok errado ou ausente é recusado e nada é gravado", async () => {
  const store = storeFalso();
  assert.equal((await hook(store, aviso("PURCHASE_APPROVED"), "errado")).status, 401);
  assert.equal((await hook(store, aviso("PURCHASE_APPROVED"), "x", { hottok: "" })).status, 500);
  assert.equal(store.dados.size, 0);
});

test("reembolso remove só o pacote reembolsado", async () => {
  const store = storeFalso();
  await hook(store, aviso("PURCHASE_APPROVED", 111, "HP1"));
  await hook(store, aviso("PURCHASE_APPROVED", 222, "HP2"));
  await hook(store, aviso("PURCHASE_REFUNDED", 111, "HP1"));
  const a = await lerAluno(store, "aluna@email.com");
  assert.equal(a.pacotes["111"].ativo, false);
  assert.equal(a.pacotes["222"].ativo, true);
  assert.equal(await temAcesso(store, "aluna@email.com"), true);
  await hook(store, aviso("PURCHASE_CHARGEBACK", 222, "HP2"));
  assert.equal(await temAcesso(store, "aluna@email.com"), false);
});

test("cancelamento de outra transação do mesmo produto não derruba o acesso", async () => {
  const store = storeFalso();
  await hook(store, aviso("PURCHASE_APPROVED", 111, "HP1"));
  await hook(store, aviso("PURCHASE_CANCELED", 111, "HP9"));
  assert.equal(await temAcesso(store, "aluna@email.com"), true);
});

test("acesso manual não é removido por aviso da Hotmart", async () => {
  const stores = novosStores();
  await adm(stores, "POST", "pacotes", { nome: "Pacote 111", hotmartProductId: "111" });
  await adm(stores, "POST", "alunos", { email: "aluna@email.com", pacote: "111" });
  await hook(stores.alunos, aviso("PURCHASE_REFUNDED", 111));
  assert.equal(await temAcesso(stores.alunos, "aluna@email.com"), true);
});

test("eventos sem efeito não liberam nada", async () => {
  const store = storeFalso();
  await hook(store, aviso("PURCHASE_BILLET_PRINTED"));
  assert.equal(store.dados.size, 0);
});

// ---------- Acesso a cada resumo ----------
async function cenario() {
  const stores = novosStores();
  await adm(stores, "POST", "pacotes", { nome: "Idade Média", hotmartProductId: "111", linkCompra: "https://pay.hotmart.com/A" });
  await adm(stores, "POST", "pacotes", { nome: "Brasil Colônia", hotmartProductId: "222", linkCompra: "https://pay.hotmart.com/B" });
  const r1 = await adm(stores, "POST", "resumos", { titulo: "Feudalismo", eixo: "História Geral", pacotes: ["111"], html: "<html><body>feudo</body></html>" });
  const r2 = await adm(stores, "POST", "resumos", { titulo: "Capitanias", eixo: "História do Brasil", pacotes: ["222"], html: "<p>cap</p>" });
  await hook(stores.alunos, aviso("PURCHASE_APPROVED", 111));
  return { stores, id1: r1.json.id, id2: r2.json.id };
}

test("aluno só abre os resumos dos pacotes que comprou", async () => {
  const { stores, id1, id2 } = await cenario();
  const aluno = await lerAluno(stores.alunos, "aluna@email.com");
  const m1 = await stores.resumosMeta.get(id1, { type: "json" });
  const m2 = await stores.resumosMeta.get(id2, { type: "json" });
  assert.equal(podeVerResumo(aluno, m1), true);
  assert.equal(podeVerResumo(aluno, m2), false);
});

test("catálogo separa por eixo e mostra link de compra do que está bloqueado", async () => {
  const { stores } = await cenario();
  const aluno = await lerAluno(stores.alunos, "aluna@email.com");
  const resumos = (await adm(stores, "GET", "resumos")).json.resumos;
  const pacotes = (await adm(stores, "GET", "pacotes")).json.pacotes;
  const c = montarCatalogo({ aluno, resumos, pacotes });
  assert.deepEqual(c.eixos.map((e) => e.nome), ["História do Brasil", "História Geral"]);
  const brasil = c.eixos[0].resumos[0];
  assert.equal(brasil.liberado, false);
  assert.equal(brasil.comprar, "https://pay.hotmart.com/B");
  assert.equal(c.eixos[1].resumos[0].liberado, true);
  assert.equal(c.eixos[1].resumos[0].comprar, null);
});

test("resumo oculto some para todos; bloquear aluno derruba tudo", async () => {
  const { stores, id1 } = await cenario();
  const aluno = await lerAluno(stores.alunos, "aluna@email.com");
  await adm(stores, "PUT", `resumos/${id1}`, { status: "oculto" });
  const m1 = await stores.resumosMeta.get(id1, { type: "json" });
  assert.equal(podeVerResumo(aluno, m1), false);
  const resumos = (await adm(stores, "GET", "resumos")).json.resumos;
  assert.equal(montarCatalogo({ aluno, resumos, pacotes: [] }).eixos.flatMap((e) => e.resumos).some((r) => r.id === id1), false);

  await adm(stores, "PUT", `resumos/${id1}`, { status: "publicado" });
  await adm(stores, "PUT", "alunos/aluna@email.com", { bloqueado: true });
  assert.equal(await temAcesso(stores.alunos, "aluna@email.com"), false);
  await definirBloqueio(stores.alunos, "aluna@email.com", false);
  assert.equal(await temAcesso(stores.alunos, "aluna@email.com"), true);
});

// ---------- Painel de administrador ----------
test("admin: valida título, arquivo, pacote inexistente e tamanho", async () => {
  const stores = novosStores();
  assert.equal((await adm(stores, "POST", "resumos", { titulo: "", html: "<p>x</p>" })).status, 400);
  assert.equal((await adm(stores, "POST", "resumos", { titulo: "A", html: "  " })).status, 400);
  assert.equal((await adm(stores, "POST", "resumos", { titulo: "A", html: "<p>x</p>", pacotes: ["nao-existe"] })).status, 400);
  assert.equal((await adm(stores, "POST", "resumos", { titulo: "A", html: "x".repeat(5_000_001) })).status, 413);
  assert.equal(stores.resumosMeta.dados.size, 0);
});

test("admin: pacotes, edição de resumo e exclusão limpam tudo", async () => {
  const stores = novosStores();
  assert.equal((await adm(stores, "POST", "pacotes", { nome: "A", hotmartProductId: "10" })).status, 201);
  assert.equal((await adm(stores, "POST", "pacotes", { nome: "A", hotmartProductId: "10" })).status, 409);
  assert.equal((await adm(stores, "POST", "pacotes", { nome: "A", linkCompra: "javascript:alert(1)" })).status, 400);
  const r = await adm(stores, "POST", "resumos", { titulo: "Resumo Um", eixo: "Eixo 1", pacotes: ["10"], html: "<p>1</p>" });
  assert.match(r.json.id, /^resumo-um-[a-z0-9]{5}$/);
  const e = await adm(stores, "PUT", `resumos/${r.json.id}`, { eixo: "Eixo 2", html: "<p>novo</p>" });
  assert.equal(e.json.eixo, "Eixo 2");
  assert.equal(await stores.resumosHtml.get(r.json.id), "<p>novo</p>");
  await adm(stores, "DELETE", "pacotes/10");
  assert.deepEqual((await stores.resumosMeta.get(r.json.id, { type: "json" })).pacotes, []);
  await adm(stores, "DELETE", `resumos/${r.json.id}`);
  assert.equal(stores.resumosHtml.dados.size + stores.resumosMeta.dados.size, 0);
  assert.equal((await adm(stores, "GET", "resumos/../../x")).status, 404);
});

test("admin: dar e tirar pacote à mão", async () => {
  const stores = novosStores();
  await adm(stores, "POST", "pacotes", { nome: "P", hotmartProductId: "5" });
  await adm(stores, "POST", "alunos", { email: "Nova@Email.com", pacote: "5" });
  assert.equal(await temAcesso(stores.alunos, "nova@email.com"), true);
  assert.equal((await adm(stores, "PUT", "alunos/nova@email.com/pacotes/5", { ativo: false })).status, 200);
  assert.equal(await temAcesso(stores.alunos, "nova@email.com"), false);
  assert.equal((await adm(stores, "PUT", "alunos/nova@email.com/pacotes/999", { ativo: false })).status, 404);
  assert.equal((await adm(stores, "POST", "alunos", { email: "x", pacote: "5" })).status, 400);
});

// ---------- Sessões, freio e página ----------
test("sessão do aluno: válida, adulterada, outro segredo, expirada", async () => {
  const token = await criarSessao("aluna@email.com", "s1");
  const cookie = `${NOME_COOKIE}=${token}`;
  assert.equal(await lerSessao(cookie, "s1"), "aluna@email.com");
  assert.equal(await lerSessao(cookie, "outro"), null);
  const [carga, assinatura] = token.split(".");
  const falsa = Buffer.from(JSON.stringify({ e: "intruso@x.com", x: Date.now() + 1e9 })).toString("base64url");
  assert.equal(await lerSessao(`${NOME_COOKIE}=${falsa}.${assinatura}`, "s1"), null);
  assert.equal(await lerSessao(`${NOME_COOKIE}=${carga}x.${assinatura}`, "s1"), null);
  assert.equal(await lerSessao(`${NOME_COOKIE}=${await criarSessao("a@b.co", "s1", -1)}`, "s1"), null);
  assert.match(cookieDeSessao(token), /HttpOnly; Secure; SameSite=Lax/);
});

test("cookie de aluno nunca vale como administrador", async () => {
  const aluno = await criarSessao("aluna@email.com", "s1");
  assert.equal(await adminLogado(`${NOME_COOKIE_ADMIN}=${aluno}`, "s1"), false);
  const admin = await criarSessaoAdmin("s1");
  assert.equal(await adminLogado(`${NOME_COOKIE_ADMIN}=${admin}`, "s1"), true);
  assert.equal(await adminLogado(`${NOME_COOKIE_ADMIN}=${admin}`, "s2"), false);
  assert.equal(await lerSessao(`${NOME_COOKIE}=${admin}`, "s1"), null);
});

test("freio: bloqueia após o máximo de falhas e libera depois da janela", async () => {
  const s = storeFalso();
  const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) await registrarFalha(s, "ip", t0 + i);
  assert.equal(await estaBloqueado(s, "ip", 5, t0 + 10), true);
  assert.equal(await estaBloqueado(s, "ip", 5, t0 + 16 * 60 * 1000), false);
  assert.equal(await estaBloqueado(s, "outro-ip", 5, t0), false);
});

test("página: injeta marca e botão antes do </body>, escapando o e-mail", () => {
  const html = injetarMarcas("<html><body>oi</body></html>", 'Licenciado para <x"@a.com');
  assert.match(html, /oi<style>/);
  assert.match(html, /&lt;x&quot;@a\.com/);
  assert.ok(html.endsWith("</body></html>"));
  assert.equal(fazerSlug("Revolução Francesa – 1789!"), "revolucao-francesa-1789");
});

// ---------- ID da Hotmart informado depois ----------
test("pacote criado sem ID Hotmart passa a receber compras depois que o ID é informado", async () => {
  const stores = novosStores();
  const criado = await adm(stores, "POST", "pacotes", { nome: "História do Brasil" });
  assert.equal(criado.status, 201);
  assert.equal(criado.json.id, "historia-do-brasil");
  assert.equal(criado.json.hotmartProductId, null);
  const compra = (transacao = "HP1") => tratarWebhookHotmart({
    store: stores.alunos, storePacotes: stores.pacotes, hottokRecebido: "segredo123", env,
    corpo: aviso("PURCHASE_APPROVED", 777, transacao),
  });

  // antes de informar o ID, a compra não cai neste pacote
  await compra();
  assert.equal((await lerAluno(stores.alunos, "aluna@email.com")).pacotes["historia-do-brasil"], undefined);
  await stores.alunos.delete("aluna@email.com");

  // depois de informar o ID, cai
  assert.equal((await adm(stores, "PUT", "pacotes/historia-do-brasil", { hotmartProductId: "777" })).status, 200);
  await compra();
  assert.equal((await lerAluno(stores.alunos, "aluna@email.com")).pacotes["historia-do-brasil"].ativo, true);

  // reembolso remove o mesmo pacote
  await tratarWebhookHotmart({
    store: stores.alunos, storePacotes: stores.pacotes, hottokRecebido: "segredo123", env,
    corpo: aviso("PURCHASE_REFUNDED", 777, "HP1"),
  });
  assert.equal(await temAcesso(stores.alunos, "aluna@email.com"), false);
});

test("ID da Hotmart não pode se repetir entre pacotes, e pode ser limpo", async () => {
  const stores = novosStores();
  await adm(stores, "POST", "pacotes", { nome: "A", hotmartProductId: "10" });
  await adm(stores, "POST", "pacotes", { nome: "B" });
  assert.equal((await adm(stores, "PUT", "pacotes/b", { hotmartProductId: "10" })).status, 409);
  assert.equal((await adm(stores, "POST", "pacotes", { nome: "C", hotmartProductId: "10" })).status, 409);
  assert.equal((await adm(stores, "PUT", "pacotes/b", { hotmartProductId: "bad id!" })).status, 400);
  assert.equal((await adm(stores, "PUT", "pacotes/10", { hotmartProductId: "" })).json.hotmartProductId, null);
  assert.equal((await adm(stores, "PUT", "pacotes/b", { hotmartProductId: "10" })).status, 200);
});

test("capa: envia, rejeita lixo, remove e some junto com o resumo", async () => {
  const stores = novosStores();
  const r = await adm(stores, "POST", "resumos", { titulo: "Com capa", eixo: "História", pacotes: [], html: "<p>x</p>" });
  const id = r.json.id;
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const a = await adm(stores, "PUT", `resumos/${id}`, { capa: png });
  assert.equal(a.status, 200);
  assert.ok(a.json.capaV);
  assert.equal(await stores.capas.get(id), png);
  assert.equal((await adm(stores, "PUT", `resumos/${id}`, { capa: "data:text/html;base64,PHNjcmlwdD4=" })).status, 400);
  assert.equal((await adm(stores, "PUT", `resumos/${id}`, { capa: "<script>" })).status, 400);
  const b = await adm(stores, "PUT", `resumos/${id}`, { capa: null });
  assert.equal(b.json.capaV, undefined);
  assert.equal(await stores.capas.get(id), null);
  await adm(stores, "PUT", `resumos/${id}`, { capa: png });
  await adm(stores, "DELETE", `resumos/${id}`);
  assert.equal(await stores.capas.get(id), null);
});

test("demo: resumo pode ser marcado e desmarcado como demonstração gratuita", async () => {
  const stores = novosStores();
  const r = await adm(stores, "POST", "resumos", { titulo: "Amostra", eixo: "História", pacotes: [], html: "<p>x</p>", demo: true });
  assert.equal(r.json.demo, true);
  const n = await adm(stores, "POST", "resumos", { titulo: "Normal", eixo: "História", pacotes: [], html: "<p>x</p>" });
  assert.equal(n.json.demo, false);
  assert.equal((await adm(stores, "PUT", `resumos/${n.json.id}`, { demo: true })).json.demo, true);
  assert.equal((await adm(stores, "PUT", `resumos/${n.json.id}`, { demo: "sim" })).json.demo, false);
});
