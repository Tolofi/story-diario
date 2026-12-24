// Publica um Story por dia, com menções. Roda com Node 24, sem dependências.
import { readdirSync } from "node:fs";

function env(nome: string): string {
  const valor = process.env[nome]?.trim();
  if (!valor) throw new Error(`Falta configurar ${nome}`);
  return valor;
}

// Token "IG..." vem do login do Instagram (sem Página); "EAA..." vem do login do Facebook.
const API = process.env.GRAPH_URL ??
  `https://graph.${process.env.IG_TOKEN?.trim().startsWith("IG") ? "instagram" : "facebook"}.com/v27.0`;
const IG_ID = env("IG_USER_ID");
const TOKEN = env("IG_TOKEN");
const BASE_FOTOS = env("BASE_FOTOS");
const mencoes = env("MENCOES")
  .split(/[\s,]+/)
  .map((u) => u.replace(/^@/, ""))
  .filter(Boolean);

const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function chamar(metodo: "GET" | "POST", caminho: string, params: Record<string, string>) {
  const corpo = new URLSearchParams(params);
  const url = `${API}/${caminho}` + (metodo === "GET" ? `?${corpo}` : "");
  const resposta = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: metodo === "POST" ? corpo : undefined,
  });
  const json: any = await resposta.json();
  if (!resposta.ok) {
    // O repositório é público: esconde os @ antes de escrever no log.
    let texto = JSON.stringify(json.error ?? json);
    for (const u of mencoes) texto = texto.replaceAll(u, "***");
    throw new Error(`Erro da API: ${texto}`);
  }
  return json;
}

// Uma foto na pasta: repete todo dia. Várias: segue a ordem dos nomes e recomeça.
const fotos = readdirSync("fotos").filter((f) => /\.jpe?g$/i.test(f)).sort();
if (!fotos.length) throw new Error("Coloque pelo menos um .jpg na pasta fotos/");
const dia = Math.floor((Date.now() - 3 * 3600_000) / 86_400_000); // dia em Brasília
const foto = fotos[dia % fotos.length];
console.log(`Foto de hoje: ${foto} | ${mencoes.length} menções`);

const { id: container } = await chamar("POST", `${IG_ID}/media`, {
  media_type: "STORIES",
  image_url: `${BASE_FOTOS}/${encodeURIComponent(foto)}`,
  user_tags: JSON.stringify(mencoes.map((username) => ({ username }))),
});

let status = "";
for (let i = 0; i < 20 && status !== "FINISHED"; i++) {
  if (i) await dormir(3000);
  status = (await chamar("GET", container, { fields: "status_code" })).status_code;
  if (status === "ERROR" || status === "EXPIRED") throw new Error(`Imagem recusada: ${status}`);
}
if (status !== "FINISHED") throw new Error("O Instagram demorou demais para processar a imagem");

// Espera até 12h de Brasília (15h UTC). Se já passou, ou se for teste, publica na hora.
if (process.env.ESPERAR === "true") {
  const falta = new Date().setUTCHours(15, 0, 0, 0) - Date.now();
  if (falta > 0) await dormir(falta);
}

const { id } = await chamar("POST", `${IG_ID}/media_publish`, { creation_id: container });
console.log(`Story publicado: ${id}`);
