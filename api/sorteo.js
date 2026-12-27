import { randomInt } from "node:crypto";

const NOMBRES = [
  "Abuelita", "Abuelito", "Tía Mona", "Tía Johanna", "Emmanuel", "Celeste",
  "Aleja", "Sebas", "Wilson", "Edison", "Gabriela", "Julio",
];

const URL_DB = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...comando) {
  const r = await fetch(URL_DB, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(comando),
  });
  const data = await r.json();
  if (!r.ok || data.error) throw new Error(data.error || "Error de base de datos");
  return data.result;
}

// Mezcla en un solo ciclo: a nadie le toca su propio nombre
function sortear() {
  const mezcla = [...NOMBRES];
  for (let i = mezcla.length - 1; i > 0; i--) {
    const j = randomInt(i);
    [mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]];
  }
  return Object.fromEntries(NOMBRES.map((n, i) => [n, mezcla[i]]));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const vistos = await redis("SMEMBERS", "amigo:vistos");
      return res.status(200).json({
        nombres: NOMBRES.map((nombre) => ({ nombre, visto: vistos.includes(nombre) })),
      });
    }
    if (req.method === "POST") {
      const { nombre } = req.body || {};
      if (!NOMBRES.includes(nombre)) return res.status(400).json({ error: "Ese nombre no está en la lista." });

      // NX: el sorteo se crea una sola vez
      await redis("SET", "amigo:sorteo", JSON.stringify(sortear()), "NX");
      const sorteo = JSON.parse(await redis("GET", "amigo:sorteo"));

      // SADD devuelve 1 solo la primera vez que se abre este nombre
      const primera = await redis("SADD", "amigo:vistos", nombre);
      if (primera !== 1) return res.status(409).json({ error: "Ese nombre ya fue abierto." });

      return res.status(200).json({ regalaA: sorteo[nombre] });
    }
    return res.status(405).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "No se pudo conectar. Intenta de nuevo." });
  }
}
