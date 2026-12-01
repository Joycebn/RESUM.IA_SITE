import test from "node:test";
import assert from "node:assert/strict";
import {
  criarLink, consumirLink, hashToken, montarEmail, enviarPeloResend, VALIDADE_MS,
} from "../netlify/shared/link.mjs";

function storeFalso() {
  const dados = new Map();
  return {
    dados,
    async get(k) { const v = dados.get(k); return v === undefined ? null : JSON.parse(v); },
    async setJSON(k, v) { dados.set(k, JSON.stringify(v)); },
    async delete(k) { dados.delete(k); },
  };
}

test("link vale uma vez só", async () => {
  const s = storeFalso();
  const t = await criarLink(s, "aluna@email.com");
  assert.equal(await consumirLink(s, t), "aluna@email.com");
  assert.equal(await consumirLink(s, t), null);
});

test("link vencido e link inventado não entram (e o vencido é apagado)", async () => {
  const s = storeFalso();
  const t0 = 1_000_000;
  const t = await criarLink(s, "aluna@email.com", t0);
  assert.equal(await consumirLink(s, t, t0 + VALIDADE_MS + 1), null);
  assert.equal(s.dados.size, 0);
  assert.equal(await consumirLink(s, "x".repeat(43)), null);
  assert.equal(await consumirLink(s, ""), null);
  assert.equal(await consumirLink(s, undefined), null);
});

test("o código não fica guardado em texto claro", async () => {
  const s = storeFalso();
  const t = await criarLink(s, "aluna@email.com");
  assert.ok(!s.dados.has(t));
  assert.ok(s.dados.has(await hashToken(t)));
  assert.ok(![...s.dados.values()].some((v) => v.includes(t)));
});

test("e-mail traz o link e escapa o endereço no HTML", () => {
  const { assunto, texto, html } = montarEmail('https://site.netlify.app/api/entrar?t=abc"<x');
  assert.match(assunto, /Resum.IA/);
  assert.ok(texto.includes("https://site.netlify.app/api/entrar?t=abc"));
  assert.ok(!html.includes('abc"<x'));
});

test("envio pelo Resend: monta o pedido certo e acusa erro", async () => {
  let pedido;
  await enviarPeloResend({
    apiKey: "re_chave", de: "Resum.IA <acesso@dominio.com>", para: "a@b.co",
    assunto: "oi", texto: "t", html: "<p>h</p>",
    fetchFn: async (url, op) => { pedido = { url, op }; return { ok: true }; },
  });
  assert.equal(pedido.url, "https://api.resend.com/emails");
  assert.equal(pedido.op.headers.Authorization, "Bearer re_chave");
  assert.deepEqual(JSON.parse(pedido.op.body).to, ["a@b.co"]);
  await assert.rejects(
    enviarPeloResend({ apiKey: "k", de: "d", para: "p", assunto: "a", texto: "t", html: "h",
      fetchFn: async () => ({ ok: false, status: 403, text: async () => "domínio não verificado" }) }),
    /403/
  );
});
