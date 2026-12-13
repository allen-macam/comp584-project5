# Rift Report

A League of Legends player lookup page powered by Riot Games' Account, Summoner, League, and Match APIs. The report shows ranked stats and lets you switch between the five most recent ranked matches and the five most recent normal Summoner's Rift matches. The Riot API key is read by the Node server and is never sent to the browser. The profile report uses Popmotion 8.1.24 for a spring reveal animation.

## Run locally

1. Get a development API key from the [Riot Developer Portal](https://developer.riotgames.com/).
2. In PowerShell, set the key and start the server:

   ```powershell
   $env:RIOT_API_KEY = "RGAPI-your-key"
   node server.js
   ```

3. Open [http://localhost:3000](http://localhost:3000).
4. Search by Riot ID (game name and tagline, such as `Player#NA1`) and select the League platform where the account plays.

Development keys expire regularly. If a lookup returns an invalid/expired-key message, generate a fresh key and restart the server. No npm dependencies are required; use Node.js 18 or newer.
