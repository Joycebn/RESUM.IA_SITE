// Detalhes que o site coloca em cada resumo aberto: botão de voltar e marca com o e-mail.

export function escaparHtml(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

export function injetarMarcas(html, textoMarca, voltar = { href: "/biblioteca/", texto: "← Biblioteca" }) {
  const marcas =
    `<style>.__voltar{position:fixed;left:8px;top:8px;z-index:2147483647;padding:6px 10px;` +
    `font:13px/1 system-ui,sans-serif;color:#1d5c63;background:rgba(255,255,255,.92);` +
    `border:1px solid #d9d3c5;border-radius:8px;text-decoration:none}` +
    `@media print{.__voltar{display:none}}</style>` +
    `<a class="__voltar" href="${escaparHtml(voltar.href)}">${escaparHtml(voltar.texto)}</a>` +
    `<div style="position:fixed;right:8px;bottom:6px;font:11px/1.2 system-ui,sans-serif;` +
    `color:#555;opacity:.55;pointer-events:none;z-index:2147483647">${escaparHtml(textoMarca)}</div>`;
  const fim = html.toLowerCase().lastIndexOf("</body>");
  return fim >= 0 ? html.slice(0, fim) + marcas + html.slice(fim) : html + marcas;
}

export function paginaMensagem(titulo, texto, status = 200, voltar = { href: "/biblioteca/", texto: "Voltar à biblioteca" }) {
  const corpo =
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaparHtml(titulo)}</title></head>` +
    `<body style="font:16px/1.5 system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#1f2a2e">` +
    `<h1 style="font:600 24px Georgia,serif">${escaparHtml(titulo)}</h1><p>${escaparHtml(texto)}</p>` +
    `<p><a href="${escaparHtml(voltar.href)}" style="color:#1d5c63">${escaparHtml(voltar.texto)}</a></p></body></html>`;
  return new Response(corpo, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
