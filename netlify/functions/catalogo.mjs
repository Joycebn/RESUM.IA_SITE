// Lista da biblioteca para o aluno (ou para o administrador, em pré-visualização).

import { getStore } from "@netlify/blobs";
import { lerSessao, adminLogado, cookieDeSaida } from "../shared/sessao.mjs";
import { lerAluno, alunoPodeEntrar } from "../shared/acesso.mjs";
import { listarJSON, montarCatalogo } from "../shared/biblioteca.mjs";

const semCache = { "Cache-Control": "private, no-store" };

export default async (req) => {
  const segredo = Netlify.env.get("SESSION_SECRET");
  if (!segredo) return Response.json({ erro: "Falta SESSION_SECRET." }, { status: 500 });

  const cookie = req.headers.get("cookie");
  const admin = await adminLogado(cookie, segredo);
  const email = await lerSessao(cookie, segredo);
  const aluno = email ? await lerAluno(getStore("alunos"), email) : null;

  if (!admin && !alunoPodeEntrar(aluno)) {
    return Response.json(
      { erro: "sessão inválida" },
      { status: 401, headers: { ...semCache, "Set-Cookie": cookieDeSaida() } }
    );
  }

  const [resumos, pacotes] = await Promise.all([
    listarJSON(getStore("resumos-meta")),
    listarJSON(getStore("pacotes")),
  ]);

  return Response.json(
    { email: email || "Administrador", ...montarCatalogo({ aluno, resumos, pacotes, comoAdmin: admin && !alunoPodeEntrar(aluno) }) },
    { headers: semCache }
  );
};

export const config = { path: "/api/catalogo" };
