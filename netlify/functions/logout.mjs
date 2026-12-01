import { cookieDeSaida } from "../shared/sessao.mjs";

export default async () =>
  new Response(null, {
    status: 303,
    headers: { Location: "/acesso/", "Set-Cookie": cookieDeSaida() },
  });

export const config = { path: "/api/logout" };
