// Regras do painel de administrador. Não sabe nada de Netlify: recebe os "stores"
// e devolve { status, json }, o que permite testar tudo sem publicar.
//
// stores: { alunos, pacotes, resumosMeta, resumosHtml }

import { normalizarEmail, emailValido } from "./sessao.mjs";
import {
  lerAluno,
  concederPacote,
  removerPacote,
  definirBloqueio,
} from "./acesso.mjs";
import { listarJSON } from "./biblioteca.mjs";

export const LIMITE_HTML = 5_000_000; // ~5 MB por resumo (limite das funções do Netlify é 6 MB)

const ok = (json = { ok: true }, status = 200) => ({ status, json });
const erro = (status, mensagem) => ({ status, json: { erro: mensagem } });
const agora = () => new Date().toISOString();

export function fazerSlug(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

export const LIMITE_CAPA = 1_500_000; // capa já reduzida pelo painel (~100 KB normalmente)
const CAPA_VALIDA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const aleatorio = () => crypto.randomUUID().replace(/-/g, "").slice(0, 5);
const ID_RESUMO = /^[a-z0-9-]{1,80}$/;
const ID_PACOTE = /^[A-Za-z0-9_-]{1,60}$/;

function textoCurto(valor, max) {
  const t = String(valor ?? "").trim();
  return t && t.length <= max ? t : null;
}

function linkValido(valor) {
  if (valor === "" || valor == null) return "";
  try {
    const u = new URL(String(valor).trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

async function pacotesInvalidos(stores, lista) {
  if (!Array.isArray(lista)) return "pacotes deve ser uma lista";
  for (const p of lista) {
    if (typeof p !== "string" || !(await stores.pacotes.get(p, { type: "json" }))) {
      return `pacote inexistente: ${p}`;
    }
  }
  return null;
}

// ---------------- Resumos ----------------
async function rotaResumos({ metodo, id, corpo, stores }) {
  if (!id) {
    if (metodo === "GET") {
      const lista = await listarJSON(stores.resumosMeta);
      return ok({ resumos: lista.sort((a, b) => (a.eixo + a.titulo).localeCompare(b.eixo + b.titulo, "pt-BR")) });
    }
    if (metodo === "POST") {
      const titulo = textoCurto(corpo?.titulo, 200);
      const eixo = textoCurto(corpo?.eixo ?? "Geral", 80);
      const pacotes = corpo?.pacotes ?? [];
      const status = corpo?.status === "oculto" ? "oculto" : "publicado";
      if (!titulo) return erro(400, "Informe o título do resumo.");
      if (!eixo) return erro(400, "Informe o eixo (até 80 letras).");
      if (typeof corpo?.html !== "string" || !corpo.html.trim()) return erro(400, "O arquivo HTML está vazio.");
      if (corpo.html.length > LIMITE_HTML) return erro(413, "Arquivo grande demais (máximo 5 MB). Reduza as imagens embutidas.");
      const problema = await pacotesInvalidos(stores, pacotes);
      if (problema) return erro(400, problema);

      const novoId = `${fazerSlug(titulo) || "resumo"}-${aleatorio()}`;
      const meta = { id: novoId, titulo, eixo, pacotes, status, demo: corpo?.demo === true, tamanho: corpo.html.length, criadoEm: agora(), atualizadoEm: agora() };
      await stores.resumosHtml.set(novoId, corpo.html);
      await stores.resumosMeta.setJSON(novoId, meta);
      return ok(meta, 201);
    }
    return erro(405, "Método não permitido.");
  }

  if (!ID_RESUMO.test(id)) return erro(404, "Resumo não encontrado.");
  const meta = await stores.resumosMeta.get(id, { type: "json" });
  if (!meta) return erro(404, "Resumo não encontrado.");

  if (metodo === "GET") return ok(meta);

  if (metodo === "DELETE") {
    await stores.resumosHtml.delete(id);
    await stores.resumosMeta.delete(id);
    if (stores.capas) await stores.capas.delete(id);
    return ok();
  }

  if (metodo === "PUT") {
    const novo = { ...meta };
    if (corpo?.titulo !== undefined) {
      novo.titulo = textoCurto(corpo.titulo, 200);
      if (!novo.titulo) return erro(400, "Título inválido.");
    }
    if (corpo?.eixo !== undefined) {
      novo.eixo = textoCurto(corpo.eixo, 80);
      if (!novo.eixo) return erro(400, "Eixo inválido.");
    }
    if (corpo?.status !== undefined) {
      if (!["publicado", "oculto"].includes(corpo.status)) return erro(400, "Status deve ser publicado ou oculto.");
      novo.status = corpo.status;
    }
    if (corpo?.demo !== undefined) novo.demo = corpo.demo === true;
    if (corpo?.pacotes !== undefined) {
      const problema = await pacotesInvalidos(stores, corpo.pacotes);
      if (problema) return erro(400, problema);
      novo.pacotes = corpo.pacotes;
    }
    if (corpo?.html !== undefined) {
      if (typeof corpo.html !== "string" || !corpo.html.trim()) return erro(400, "O arquivo HTML está vazio.");
      if (corpo.html.length > LIMITE_HTML) return erro(413, "Arquivo grande demais (máximo 5 MB).");
      await stores.resumosHtml.set(id, corpo.html);
      novo.tamanho = corpo.html.length;
    }
    if (corpo?.capa !== undefined) {
      if (!stores.capas) return erro(500, "Armazenamento de capas indisponível.");
      if (corpo.capa === null) {
        await stores.capas.delete(id);
        delete novo.capaV;
      } else {
        if (typeof corpo.capa !== "string" || !CAPA_VALIDA.test(corpo.capa)) return erro(400, "Capa inválida. Use uma imagem JPG, PNG ou WebP.");
        if (corpo.capa.length > LIMITE_CAPA) return erro(413, "Imagem da capa grande demais.");
        await stores.capas.set(id, corpo.capa);
        novo.capaV = Date.now();
      }
    }
    novo.atualizadoEm = agora();
    await stores.resumosMeta.setJSON(id, novo);
    return ok(novo);
  }

  return erro(405, "Método não permitido.");
}

async function idHotmartEmUso(stores, idHotmart, exceto) {
  for (const p of await listarJSON(stores.pacotes)) {
    if (p.id !== exceto && p.hotmartProductId && String(p.hotmartProductId) === idHotmart) return true;
  }
  return false;
}

// ---------------- Pacotes ----------------
async function rotaPacotes({ metodo, id, corpo, stores }) {
  if (!id) {
    if (metodo === "GET") {
      const lista = await listarJSON(stores.pacotes);
      return ok({ pacotes: lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) });
    }
    if (metodo === "POST") {
      const nome = textoCurto(corpo?.nome, 100);
      if (!nome) return erro(400, "Informe o nome do pacote.");
      const link = linkValido(corpo?.linkCompra);
      if (link === null) return erro(400, "O link de compra precisa começar com https://");
      const idHotmart = String(corpo?.hotmartProductId ?? "").trim();
      const novoId = idHotmart || fazerSlug(nome);
      if (!ID_PACOTE.test(novoId)) return erro(400, "ID do produto inválido (use só letras, números, - e _).");
      if (await stores.pacotes.get(novoId, { type: "json" })) return erro(409, "Já existe um pacote com esse ID.");
      if (idHotmart && (await idHotmartEmUso(stores, idHotmart))) return erro(409, "Outro pacote já usa esse ID da Hotmart.");
      const pacote = { id: novoId, nome, hotmartProductId: idHotmart || null, linkCompra: link, criadoEm: agora() };
      await stores.pacotes.setJSON(novoId, pacote);
      return ok(pacote, 201);
    }
    return erro(405, "Método não permitido.");
  }

  const pacote = await stores.pacotes.get(id, { type: "json" });
  if (!pacote) return erro(404, "Pacote não encontrado.");

  if (metodo === "PUT") {
    if (corpo?.nome !== undefined) {
      const nome = textoCurto(corpo.nome, 100);
      if (!nome) return erro(400, "Nome inválido.");
      pacote.nome = nome;
    }
    if (corpo?.linkCompra !== undefined) {
      const link = linkValido(corpo.linkCompra);
      if (link === null) return erro(400, "O link de compra precisa começar com https://");
      pacote.linkCompra = link;
    }
    if (corpo?.hotmartProductId !== undefined) {
      const idHotmart = String(corpo.hotmartProductId ?? "").trim();
      if (idHotmart && !ID_PACOTE.test(idHotmart)) return erro(400, "ID do produto inválido (use só letras, números, - e _).");
      if (idHotmart && (await idHotmartEmUso(stores, idHotmart, id))) return erro(409, "Outro pacote já usa esse ID da Hotmart.");
      pacote.hotmartProductId = idHotmart || null;
    }
    await stores.pacotes.setJSON(id, pacote);
    return ok(pacote);
  }

  if (metodo === "DELETE") {
    // Tira o pacote dos resumos que o usavam (eles ficam sem ninguém com acesso até você escolher outro).
    for (const r of await listarJSON(stores.resumosMeta)) {
      if ((r.pacotes || []).includes(id)) {
        await stores.resumosMeta.setJSON(r.id, { ...r, pacotes: r.pacotes.filter((p) => p !== id) });
      }
    }
    await stores.pacotes.delete(id);
    return ok();
  }

  return erro(405, "Método não permitido.");
}

// ---------------- Alunos ----------------
async function rotaAlunos({ metodo, partes, corpo, stores }) {
  const [, emailBruto, sub, pacoteId] = partes;

  if (!emailBruto) {
    if (metodo === "GET") {
      const { blobs } = await stores.alunos.list();
      const alunos = [];
      for (const { key } of blobs) {
        const a = await lerAluno(stores.alunos, key);
        if (a) alunos.push({ email: key, status: a.status, pacotes: a.pacotes, atualizadoEm: a.atualizadoEm });
      }
      return ok({ alunos: alunos.sort((a, b) => a.email.localeCompare(b.email)) });
    }
    if (metodo === "POST") {
      const email = normalizarEmail(corpo?.email);
      if (!emailValido(email)) return erro(400, "E-mail inválido.");
      if (typeof corpo?.pacote !== "string" || !(await stores.pacotes.get(corpo.pacote, { type: "json" }))) {
        return erro(400, "Escolha um pacote que exista.");
      }
      await concederPacote(stores.alunos, email, corpo.pacote, { origem: "manual" });
      return ok({ ok: true, email });
    }
    return erro(405, "Método não permitido.");
  }

  const email = normalizarEmail(emailBruto);
  if (!emailValido(email)) return erro(400, "E-mail inválido.");
  const aluno = await lerAluno(stores.alunos, email);
  if (!aluno) return erro(404, "Aluno não encontrado.");

  if (!sub) {
    if (metodo === "GET") return ok({ email, ...aluno });
    if (metodo === "PUT") {
      if (typeof corpo?.bloqueado !== "boolean") return erro(400, "Informe bloqueado: true ou false.");
      await definirBloqueio(stores.alunos, email, corpo.bloqueado);
      return ok({ ok: true, email, status: corpo.bloqueado ? "bloqueado" : "ativo" });
    }
    if (metodo === "DELETE") {
      await stores.alunos.delete(email);
      return ok();
    }
    return erro(405, "Método não permitido.");
  }

  if (sub === "pacotes" && pacoteId && metodo === "PUT") {
    if (typeof corpo?.ativo !== "boolean") return erro(400, "Informe ativo: true ou false.");
    if (corpo.ativo) {
      if (!(await stores.pacotes.get(pacoteId, { type: "json" }))) return erro(404, "Pacote não encontrado.");
      await concederPacote(stores.alunos, email, pacoteId, { origem: "manual" });
    } else if (!(await removerPacote(stores.alunos, email, pacoteId, { origem: "manual", motivo: "removido pelo administrador" }))) {
      return erro(404, "O aluno não tem esse pacote.");
    }
    return ok();
  }

  return erro(404, "Rota não encontrada.");
}

export async function tratarAdmin({ metodo, partes, corpo, stores }) {
  const [recurso, id] = partes;
  try {
    if (recurso === "resumos") return await rotaResumos({ metodo, id, corpo, stores });
    if (recurso === "pacotes") return await rotaPacotes({ metodo, id, corpo, stores });
    if (recurso === "alunos") return await rotaAlunos({ metodo, partes, corpo, stores });
    return erro(404, "Rota não encontrada.");
  } catch (e) {
    console.error("Erro no admin:", e);
    return erro(500, "Erro interno. Tente de novo.");
  }
}
