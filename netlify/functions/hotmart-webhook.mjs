import { getStore } from "@netlify/blobs";
import { tratarWebhookHotmart } from "../shared/acesso.mjs";

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Use POST", { status: 405 });
  }

  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }

  const resultado = await tratarWebhookHotmart({
    store: getStore("alunos"),
    storePacotes: getStore("pacotes"),
    // A Hotmart envia o token no cabeçalho; aceitamos também no corpo (versão antiga).
    hottokRecebido: req.headers.get("x-hotmart-hottok") || corpo?.hottok || "",
    corpo,
    env: { hottok: Netlify.env.get("HOTMART_HOTTOK") },
  });

  return Response.json(
    { ok: resultado.status === 200, mensagem: resultado.mensagem },
    { status: resultado.status }
  );
};

export const config = { path: "/api/hotmart-webhook" };
