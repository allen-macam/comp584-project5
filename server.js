const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3000;
const API_KEY = process.env.RIOT_API_KEY?.trim();
const PLATFORMS = {
  na1: { host: "na1.api.riotgames.com", routing: "americas", label: "NORTH AMERICA" },
  br1: { host: "br1.api.riotgames.com", routing: "americas", label: "BRAZIL" },
  la1: { host: "la1.api.riotgames.com", routing: "americas", label: "LATIN AMERICA NORTH" },
  la2: { host: "la2.api.riotgames.com", routing: "americas", label: "LATIN AMERICA SOUTH" },
  euw1: { host: "euw1.api.riotgames.com", routing: "europe", label: "EUROPE WEST" },
  eun1: { host: "eun1.api.riotgames.com", routing: "europe", label: "EUROPE NORDIC & EAST" },
  tr1: { host: "tr1.api.riotgames.com", routing: "europe", label: "TURKEY" },
  ru: { host: "ru.api.riotgames.com", routing: "europe", label: "RUSSIA" },
  kr: { host: "kr.api.riotgames.com", routing: "asia", label: "KOREA" },
  jp1: { host: "jp1.api.riotgames.com", routing: "asia", label: "JAPAN" },
  oc1: { host: "oc1.api.riotgames.com", routing: "sea", label: "OCEANIA" },
  ph2: { host: "ph2.api.riotgames.com", routing: "sea", label: "PHILIPPINES" },
  sg2: { host: "sg2.api.riotgames.com", routing: "sea", label: "SINGAPORE" },
  th2: { host: "th2.api.riotgames.com", routing: "sea", label: "THAILAND" },
  tw2: { host: "tw2.api.riotgames.com", routing: "sea", label: "TAIWAN" },
  vn2: { host: "vn2.api.riotgames.com", routing: "sea", label: "VIETNAM" },
};
const MATCH_QUEUES = [
  { type: "ranked", id: 420, label: "RANKED SOLO/DUO" },
  { type: "ranked", id: 440, label: "RANKED FLEX" },
  { type: "unranked", id: 400, label: "NORMAL DRAFT" },
  { type: "unranked", id: 430, label: "NORMAL BLIND" },
];
const PUBLIC_FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
};

async function riotGet(url, requestName) {
  const response = await fetch(url, {
    headers: { "X-Riot-Token": API_KEY },
  });
  if (!response.ok) {
    const messages = {
      401: "Riot did not receive an API key (401). Restart this server from the PowerShell window where RIOT_API_KEY is set.",
      403: "Riot denied the request (403). The API key may be invalid or revoked, or the API endpoint may be unsupported.",
      404: "Riot could not find the requested player or match.",
      429: "Riot rate limit reached. Wait briefly, then try again.",
    };
    const message = messages[response.status] || `Riot API request failed (${response.status}).`;
    const error = new Error(`${requestName}: ${message}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function getRecentMatches(puuid, routing) {
  const matchIdsByQueue = await Promise.all(
    MATCH_QUEUES.map(async (queue) => {
      const params = new URLSearchParams({ start: "0", count: "5", queue: String(queue.id) });
      const matchIds = await riotGet(
        `https://${routing}.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?${params}`,
        `Recent ${queue.label} matches (Match-v5)`,
      );
      return matchIds.map((matchId) => ({ matchId, ...queue }));
    }),
  );

  const matches = [];
  for (const candidate of matchIdsByQueue.flat()) {
    const match = await riotGet(
      `https://${routing}.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(candidate.matchId)}`,
      `Match details (${candidate.matchId})`,
    );
    const participant = match.info.participants.find((entry) => entry.puuid === puuid);
    if (!participant) {
      throw new Error(`The player's account was not present in match ${candidate.matchId}.`);
    }

    matches.push({
      type: candidate.type,
      queueLabel: candidate.label,
      gameCreation: match.info.gameCreation,
      gameDuration: match.info.gameDuration,
      championName: participant.championName,
      kills: participant.kills,
      deaths: participant.deaths,
      assists: participant.assists,
      won: participant.win,
    });
  }

  return {
    ranked: matches.filter((match) => match.type === "ranked").sort((a, b) => b.gameCreation - a.gameCreation).slice(0, 5),
    unranked: matches.filter((match) => match.type === "unranked").sort((a, b) => b.gameCreation - a.gameCreation).slice(0, 5),
  };
}

async function lookupPlayer(requestUrl) {
  if (!API_KEY) {
    const error = new Error("The server is missing RIOT_API_KEY. Set it in your environment and restart the app.");
    error.status = 503;
    throw error;
  }

  const params = new URL(requestUrl, `http://localhost:${PORT}`).searchParams;
  const gameName = params.get("gameName")?.trim();
  const tagLine = params.get("tagLine")?.trim();
  const platform = params.get("platform")?.toLowerCase();
  const platformConfig = PLATFORMS[platform];
  if (!gameName || !tagLine || !platformConfig) {
    const error = new Error("Enter a Riot ID (game name and tagline) and choose a region.");
    error.status = 400;
    throw error;
  }

  const encodedName = encodeURIComponent(gameName);
  const encodedTag = encodeURIComponent(tagLine);
  const account = await riotGet(
    `https://${platformConfig.routing}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodedName}/${encodedTag}`,
    "Riot ID lookup (Account-v1)",
  );
  const summoner = await riotGet(
    `https://${platformConfig.host}/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(account.puuid)}`,
    "Summoner profile (Summoner-v4)",
  );
  const entries = await riotGet(
    `https://${platformConfig.host}/lol/league/v4/entries/by-puuid/${encodeURIComponent(account.puuid)}`,
    "Ranked stats (League-v4)",
  );
  const matches = await getRecentMatches(account.puuid, platformConfig.routing);

  return {
    gameName: account.gameName,
    tagLine: account.tagLine,
    summonerLevel: summoner.summonerLevel,
    region: platformConfig.label,
    ranked: entries.map((entry) => ({
      queueType: entry.queueType,
      tier: entry.tier,
      rank: entry.rank,
      leaguePoints: entry.leaguePoints,
      wins: entry.wins,
      losses: entry.losses,
    })),
    matches,
  };
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://localhost:${PORT}`);

  if (request.method === "GET" && requestUrl.pathname === "/api/player") {
    try {
      const player = await lookupPlayer(request.url);
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(player));
    } catch (error) {
      response.writeHead(error.status || 502, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  const publicFile = PUBLIC_FILES[requestUrl.pathname];
  if (request.method === "GET" && publicFile) {
    try {
      const filePath = path.join(__dirname, "public", publicFile[0]);
      const contents = await readFile(filePath);
      response.writeHead(200, { "Content-Type": publicFile[1] });
      response.end(contents);
    } catch {
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Unable to load the webpage.");
    }
    return;
  }

  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Not found");
});

server.listen(PORT, () => {
  console.log(`Rift Report is ready at http://localhost:${PORT}`);
  console.log(`Riot API key: ${API_KEY ? "loaded" : "missing"}`);
});
