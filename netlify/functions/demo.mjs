// Demonstração gratuita (/demo/<id>): só abre resumos que a administradora marcou como demo.

import { getStore } from "@netlify/blobs";
import { injetarMarcas, paginaMensagem } from "../shared/pagina.mjs";

const VOLTAR = { href: "/", texto: "← Voltar ao site" };

export default async (req) => {
  const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/demo\//, "").replace(/\/$/, ""));
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return paginaMensagem("Demonstração não encontrada", "Esse endereço não existe.", 404, { href: "/", texto: "Ir para o site" });

  const meta = await getStore("resumos-meta").get(id, { type: "json" });
  if (!meta || meta.demo !== true || meta.status !== "publicado") {
    return paginaMensagem("Demonstração não encontrada", "Essa demonstração não está disponível.", 404, { href: "/", texto: "Ir para o site" });
  }
  const html = await getStore("resumos-html").get(id);
  if (html == null) return paginaMensagem("Demonstração indisponível", "Não encontramos o conteúdo.", 404, { href: "/", texto: "Ir para o site" });

  return new Response(injetarMarcas(html, "Demonstração gratuita · Resum.IA", VOLTAR), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
};

export const config = { path: "/demo/*" };
