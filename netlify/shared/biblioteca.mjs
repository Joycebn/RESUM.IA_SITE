// Monta a biblioteca (resumos separados por eixo) para um aluno.

import { podeVerResumo } from "./acesso.mjs";

export async function listarJSON(store) {
  const { blobs } = await store.list();
  const itens = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  return itens.filter(Boolean);
}

const ordenar = (a, b) =>
  String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });

// Só entram resumos publicados. Os que o aluno não comprou aparecem bloqueados,
// com o link de compra do primeiro pacote que tiver um.
export function montarCatalogo({ aluno, resumos, pacotes, comoAdmin = false }) {
  const porId = new Map(pacotes.map((p) => [p.id, p]));
  const eixos = new Map();

  for (const r of resumos) {
    if (r.status !== "publicado") continue;
    const liberado = comoAdmin || podeVerResumo(aluno, r);
    const comprar = liberado
      ? null
      : (r.pacotes || []).map((id) => porId.get(id)?.linkCompra).find(Boolean) || null;
    if (!eixos.has(r.eixo)) eixos.set(r.eixo, []);
    eixos.get(r.eixo).push({ id: r.id, titulo: r.titulo, liberado, comprar, capaV: r.capaV || null });
  }

  return {
    eixos: [...eixos.keys()].sort(ordenar).map((nome) => ({
      nome,
      resumos: eixos.get(nome).sort((a, b) => ordenar(a.titulo, b.titulo)),
    })),
  };
}
