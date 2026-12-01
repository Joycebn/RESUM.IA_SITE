// Freio contra tentativas em sequência (senha do admin e e-mails no login).

const JANELA_MS = 15 * 60 * 1000;

export async function estaBloqueado(store, chave, maximo, agora = Date.now()) {
  const r = await store.get(chave, { type: "json" });
  return Boolean(r && agora - r.desde < JANELA_MS && r.n >= maximo);
}

export async function registrarFalha(store, chave, agora = Date.now()) {
  const r = await store.get(chave, { type: "json" });
  const novo = r && agora - r.desde < JANELA_MS ? { n: r.n + 1, desde: r.desde } : { n: 1, desde: agora };
  await store.setJSON(chave, novo);
}

export async function limparFalhas(store, chave) {
  await store.delete(chave);
}

export function ipDe(req, context) {
  return context?.ip || req.headers.get("x-nf-client-connection-ip") || "desconhecido";
}
