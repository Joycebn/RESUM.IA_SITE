// Quem tem acesso a quê. Cada aluno guarda uma lista de PACOTES (um pacote = um
// produto da Hotmart, ou um pacote criado só por você). Cada resumo diz quais
// pacotes o liberam. Recebe o "store" de fora para poder ser testado.
//
// Registro do aluno (store "alunos", chave = e-mail):
//   { status: "ativo" | "bloqueado",
//     pacotes: { "<idDoPacote>": { ativo, origem: "hotmart"|"manual", transacao?, ... } } }

import { normalizarEmail, emailValido, iguais } from "./sessao.mjs";

const EVENTOS_QUE_LIBERAM = new Set(["PURCHASE_APPROVED", "PURCHASE_COMPLETE"]);
const EVENTOS_QUE_REVOGAM = new Set([
  "PURCHASE_REFUNDED",
  "PURCHASE_CHARGEBACK",
  "PURCHASE_CANCELED",
]);

export async function lerAluno(store, email) {
  if (!emailValido(email)) return null;
  const r = await store.get(email, { type: "json" });
  if (!r) return null;
  return {
    status: r.status === "bloqueado" ? "bloqueado" : "ativo",
    pacotes: r.pacotes || {},
    criadoEm: r.criadoEm,
    atualizadoEm: r.atualizadoEm,
  };
}

async function salvarAluno(store, email, aluno) {
  const agora = new Date().toISOString();
  await store.setJSON(email, { ...aluno, criadoEm: aluno.criadoEm || agora, atualizadoEm: agora });
}

export function pacotesAtivos(aluno) {
  if (!aluno) return [];
  return Object.entries(aluno.pacotes)
    .filter(([, v]) => v && v.ativo)
    .map(([id]) => id);
}

// Pode entrar no site: não está bloqueado e tem pelo menos um pacote ativo.
export function alunoPodeEntrar(aluno) {
  return Boolean(aluno && aluno.status !== "bloqueado" && pacotesAtivos(aluno).length > 0);
}

export async function temAcesso(store, email) {
  return alunoPodeEntrar(await lerAluno(store, email));
}

// Pode abrir ESTE resumo: resumo publicado e algum pacote ativo dele está no aluno.
export function podeVerResumo(aluno, resumo) {
  if (!resumo || resumo.status !== "publicado" || !alunoPodeEntrar(aluno)) return false;
  const ativos = new Set(pacotesAtivos(aluno));
  return (resumo.pacotes || []).some((p) => ativos.has(p));
}

export async function concederPacote(store, email, pacoteId, extra = {}) {
  const aluno = (await lerAluno(store, email)) || { status: "ativo", pacotes: {} };
  aluno.pacotes[pacoteId] = { ativo: true, desde: new Date().toISOString(), ...extra };
  await salvarAluno(store, email, aluno);
}

export async function removerPacote(store, email, pacoteId, extra = {}) {
  const aluno = await lerAluno(store, email);
  if (!aluno || !aluno.pacotes[pacoteId]) return false;
  aluno.pacotes[pacoteId] = {
    ...aluno.pacotes[pacoteId],
    ativo: false,
    removidoEm: new Date().toISOString(),
    ...extra,
  };
  await salvarAluno(store, email, aluno);
  return true;
}

export async function definirBloqueio(store, email, bloqueado) {
  const aluno = await lerAluno(store, email);
  if (!aluno) return false;
  aluno.status = bloqueado ? "bloqueado" : "ativo";
  await salvarAluno(store, email, aluno);
  return true;
}

// Descobre qual pacote corresponde ao produto da Hotmart: o pacote cujo campo
// "ID Hotmart" é igual ao do aviso. Se nenhum tiver esse campo, usa o próprio
// ID do produto como ID do pacote (comportamento de quando o pacote foi criado já com o ID).
export async function resolverPacote(storePacotes, produtoId) {
  if (!storePacotes) return produtoId;
  const { blobs } = await storePacotes.list();
  for (const { key } of blobs) {
    const p = await storePacotes.get(key, { type: "json" });
    if (p && p.hotmartProductId && String(p.hotmartProductId).trim() === produtoId) return p.id;
  }
  return produtoId;
}

// Trata o aviso (webhook) da Hotmart. O pacote do aluno usa o ID do produto da
// Hotmart como identificador, então "comprou o produto 123" libera o pacote "123".
export async function tratarWebhookHotmart({ store, storePacotes, hottokRecebido, corpo, env }) {
  if (!env.hottok) {
    return { status: 500, mensagem: "HOTMART_HOTTOK não configurado" };
  }
  if (!iguais(hottokRecebido, env.hottok)) {
    return { status: 401, mensagem: "hottok inválido" };
  }

  const evento = corpo?.event;
  const dados = corpo?.data || {};
  const email = normalizarEmail(dados.buyer?.email);
  const produtoId = String(dados.product?.id ?? "").trim();
  const transacao = dados.purchase?.transaction ?? null;

  if (!emailValido(email) || !produtoId) {
    return { status: 200, mensagem: "aviso sem e-mail ou produto, ignorado" };
  }

  const pacoteId = await resolverPacote(storePacotes, produtoId);

  if (EVENTOS_QUE_LIBERAM.has(evento)) {
    await concederPacote(store, email, pacoteId, { origem: "hotmart", transacao, produtoId });
    return { status: 200, mensagem: "pacote liberado" };
  }

  if (EVENTOS_QUE_REVOGAM.has(evento)) {
    const aluno = await lerAluno(store, email);
    const atual = aluno?.pacotes[pacoteId];
    if (!atual) return { status: 200, mensagem: "nada a remover" };
    // Acesso dado à mão (presente, suporte) não é removido por aviso da Hotmart.
    if (atual.origem === "manual") {
      return { status: 200, mensagem: "acesso manual mantido" };
    }
    // Aviso de outra compra do mesmo produto: não mexe nesta.
    if (atual.transacao && transacao && atual.transacao !== transacao) {
      return { status: 200, mensagem: "outra transação, nada a fazer" };
    }
    await removerPacote(store, email, pacoteId, { motivo: evento });
    return { status: 200, mensagem: "pacote removido" };
  }

  return { status: 200, mensagem: "evento ignorado" };
}
