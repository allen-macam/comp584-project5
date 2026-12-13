const form = document.querySelector("#lookup-form");
const searchButton = document.querySelector("#search-button");
const statusMessage = document.querySelector("#status-message");
const result = document.querySelector("#result");
const emptyState = document.querySelector("#empty-state");
const profileCard = document.querySelector("#profile-card");
const matchList = document.querySelector("#match-list");
const matchTabs = document.querySelectorAll(".match-tab");
let currentPlayer;

const queueLabels = {
  RANKED_SOLO_5x5: "SOLO / DUO",
  RANKED_FLEX_SR: "FLEX 5V5",
  RANKED_FLEX_TT: "FLEX 3V3",
};

function renderRank(entry) {
  const label = queueLabels[entry.queueType] || entry.queueType.replaceAll("_", " ");
  const rank = `${entry.tier} ${entry.rank}`;
  const games = entry.wins + entry.losses;
  const winRate = games ? Math.round((entry.wins / games) * 100) : 0;
  const card = document.createElement("article");
  card.className = "rank-card";
  card.innerHTML = `
    <div class="rank-card-head"><span class="queue-label"></span><span class="rank-symbol" aria-hidden="true">✦</span></div>
    <p class="rank-tier"></p>
    <div class="rank-points"><strong></strong><span>LP</span></div>
    <div class="rank-meter"><span></span></div>
    <div class="rank-record"><span class="record-wins"></span><span class="record-losses"></span><span class="record-rate"></span></div>`;
  card.querySelector(".queue-label").textContent = label;
  card.querySelector(".rank-tier").textContent = rank;
  card.querySelector(".rank-points strong").textContent = entry.leaguePoints;
  card.querySelector(".rank-card-head .rank-symbol").setAttribute("aria-label", `${rank} rank`);
  card.querySelector(".rank-meter span").style.width = `${winRate}%`;
  card.querySelector(".record-wins").textContent = `${entry.wins}W`;
  card.querySelector(".record-losses").textContent = `${entry.losses}L`;
  card.querySelector(".record-rate").textContent = `${winRate}% WIN`;
  return card;
}

function renderMatch(match) {
  const card = document.createElement("article");
  card.className = `match-card ${match.won ? "is-win" : "is-loss"}`;
  card.innerHTML = `
    <div class="match-card-top"><span class="match-queue"></span><time class="match-date"></time></div>
    <div class="match-card-main"><strong class="match-champion"></strong><span class="match-outcome"></span></div>
    <div class="match-card-bottom"><span class="match-kda"></span><span class="match-duration"></span></div>`;
  card.querySelector(".match-queue").textContent = match.queueLabel;
  card.querySelector(".match-date").dateTime = new Date(match.gameCreation).toISOString();
  card.querySelector(".match-date").textContent = new Date(match.gameCreation).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  card.querySelector(".match-champion").textContent = match.championName;
  card.querySelector(".match-outcome").textContent = match.won ? "VICTORY" : "DEFEAT";
  card.querySelector(".match-kda").textContent = `${match.kills} / ${match.deaths} / ${match.assists} KDA`;
  const minutes = Math.floor(match.gameDuration / 60);
  const seconds = String(match.gameDuration % 60).padStart(2, "0");
  card.querySelector(".match-duration").textContent = `${minutes}:${seconds}`;
  return card;
}

function renderMatches(type) {
  const matches = currentPlayer.matches[type];
  matchList.replaceChildren();
  if (!matches.length) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "match-empty";
    emptyMessage.textContent = type === "ranked"
      ? "No recent Ranked Solo/Duo or Flex matches found."
      : "No recent normal Summoner's Rift matches found.";
    matchList.append(emptyMessage);
    return;
  }
  matches.forEach((match) => matchList.append(renderMatch(match)));
}

function animateProfile() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    profileCard.style.opacity = "1";
    profileCard.style.transform = "none";
    return;
  }

  if (window.popmotion?.spring) {
    window.popmotion.spring({ from: 0, to: 1, stiffness: 180, damping: 18 }).start({
      update: (value) => {
        profileCard.style.opacity = value;
        profileCard.style.transform = `translateY(${(1 - value) * 18}px) scale(${0.985 + value * 0.015})`;
      },
    });
  } else {
    profileCard.animate(
      [{ opacity: 0, transform: "translateY(18px) scale(.985)" }, { opacity: 1, transform: "translateY(0) scale(1)" }],
      { duration: 520, easing: "cubic-bezier(.2, 1.4, .4, 1)", fill: "both" },
    );
  }
}

matchTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    matchTabs.forEach((item) => {
      const selected = item === tab;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    if (currentPlayer) renderMatches(tab.dataset.matchType);
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const gameName = document.querySelector("#game-name").value.trim();
  const tagLine = document.querySelector("#tag-line").value.trim();
  const platform = document.querySelector("#platform").value;
  const query = new URLSearchParams({ gameName, tagLine, platform });

  searchButton.disabled = true;
  searchButton.classList.add("is-loading");
  statusMessage.textContent = "Connecting to Riot Games…";
  statusMessage.classList.remove("is-error");

  try {
    const response = await fetch(`/api/player?${query}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Player lookup failed.");

    document.querySelector("#player-name").textContent = data.gameName;
    document.querySelector("#player-tag").textContent = data.tagLine;
    document.querySelector("#summoner-level").textContent = data.summonerLevel;
    document.querySelector("#player-region").textContent = `${data.region} SERVER · PLAYER REPORT`;
    document.querySelector("#queue-count").textContent = data.ranked.length;

    const rankGrid = document.querySelector("#rank-grid");
    rankGrid.replaceChildren();
    if (data.ranked.length) {
      data.ranked.forEach((entry) => rankGrid.append(renderRank(entry)));
    } else {
      const unranked = document.createElement("p");
      unranked.className = "unranked-message";
      unranked.textContent = "No ranked queue placements found for this player.";
      rankGrid.append(unranked);
    }

    currentPlayer = data;
    matchTabs.forEach((tab) => {
      const selected = tab.dataset.matchType === "ranked";
      tab.classList.toggle("is-active", selected);
      tab.setAttribute("aria-pressed", String(selected));
    });
    renderMatches("ranked");

    emptyState.hidden = true;
    result.hidden = false;
    statusMessage.textContent = "";
    profileCard.style.opacity = "0";
    profileCard.style.transform = "translateY(18px)";
    animateProfile();
  } catch (error) {
    statusMessage.textContent = error.message;
    statusMessage.classList.add("is-error");
    result.hidden = true;
    emptyState.hidden = false;
  } finally {
    searchButton.disabled = false;
    searchButton.classList.remove("is-loading");
  }
});
