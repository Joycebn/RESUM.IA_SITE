// Dados públicos da página de vendas: eixos, demonstrações gratuitas e link de compra.

import { getStore } from "@netlify/blobs";
import { listarJSON } from "../shared/biblioteca.mjs";

export default async () => {
  const [resumos, pacotes] = await Promise.all([
    listarJSON(getStore("resumos-meta")),
    listarJSON(getStore("pacotes")),
  ]);
  const publicados = resumos.filter((r) => r.status === "publicado");

  const contagem = new Map();
  for (const r of publicados) contagem.set(r.eixo, (contagem.get(r.eixo) || 0) + 1);
  const eixos = [...contagem.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" }))
    .map(([nome, total]) => ({ nome, total }));

  const demos = publicados
    .filter((r) => r.demo === true)
    .sort((a, b) => (a.eixo + a.titulo).localeCompare(b.eixo + b.titulo, "pt-BR"))
    .map((r) => ({ id: r.id, titulo: r.titulo, eixo: r.eixo, capaV: r.capaV || null }));

  const comprar = pacotes.map((p) => p.linkCompra).find(Boolean) || null;

  return Response.json(
    { eixos, total: publicados.length, demos, comprar },
    { headers: { "Cache-Control": "public, max-age=60" } }
  );
};

export const config = { path: "/api/vitrine" };
