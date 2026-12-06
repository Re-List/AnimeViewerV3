// frontend/src/services/anilistService.js
import axios from "axios";

const ANILIST_API = "https://graphql.anilist.co";

export function getAniListToken() {
  return localStorage.getItem("anilist_token") || null;
}

export function saveAniListToken(token) {
  if (token) {
    localStorage.setItem("anilist_token", token.trim());
  }
}

export function removeAniListToken() {
  localStorage.removeItem("anilist_token");
  localStorage.removeItem("anilist_user");
}

export function getAniListUser() {
  try {
    const raw = localStorage.getItem("anilist_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Fetches the logged-in user's profile info
export async function fetchViewerProfile(token) {
  const query = `
    query {
      Viewer {
        id
        name
        avatar { large medium }
      }
    }
  `;
  try {
    const res = await axios.post(
      ANILIST_API,
      { query },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );
    const viewer = res.data?.data?.Viewer;
    if (viewer) {
      localStorage.setItem("anilist_user", JSON.stringify(viewer));
    }
    return viewer;
  } catch (err) {
    console.error("Failed to fetch AniList viewer profile:", err);
    return null;
  }
}

// Automatically syncs the watched episode to AniList
export async function syncEpisodeToAniList(malId, episode, isCompleted = false) {
  const token = getAniListToken();
  if (!token || !malId) return;

  const mutation = `
    mutation ($idMal: Int, $progress: Int, $status: MediaListStatus) {
      SaveMediaListEntry (idMal: $idMal, progress: $progress, status: $status) {
        id
        status
        progress
      }
    }
  `;

  const variables = {
    idMal: parseInt(malId, 10),
    progress: parseInt(episode, 10),
    status: isCompleted ? "COMPLETED" : "CURRENT",
  };

  try {
    await axios.post(
      ANILIST_API,
      { query: mutation, variables },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      }
    );
    console.log(`[AniList] Auto-synced MAL ${malId} to episode ${episode}`);
  } catch (err) {
    console.warn("[AniList] Auto-sync skipped or failed:", err.message);
  }
}

// Continue Watching stores whatever title it was given when an episode was
// opened, and older rows kept the Japanese one. AniList knows the English
// title for a MAL id without a token, so the English names are fetched once
// and cached for the lists that show them.
const ENGLISH_TITLES_KEY = "relist_english_titles";
const KANA_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9f]/;

export function readEnglishTitleCache() {
  try {
    const raw = localStorage.getItem(ENGLISH_TITLES_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function readCachedEnglishTitle(malId) {
  if (!malId) return null;
  return readEnglishTitleCache()[malId] || null;
}

function writeEnglishTitleCache(map) {
  try {
    localStorage.setItem(ENGLISH_TITLES_KEY, JSON.stringify(map));
  } catch {
    // storage unavailable
  }
}

export async function fetchEnglishTitles(malIds) {
  const ids = [
    ...new Set(
      (malIds || []).map((value) => parseInt(value, 10)).filter((value) => Number.isInteger(value) && value > 0)
    ),
  ].slice(0, 60);
  if (!ids.length) return {};

  const fields = ids.map((id, index) => `m${index}: Media(idMal: ${id}) { title { english } }`).join("\n");
  const query = `query {\n${fields}\n}`;

  const res = await axios.post(
    ANILIST_API,
    { query },
    { headers: { "Content-Type": "application/json", Accept: "application/json" }, timeout: 15000 }
  );

  const data = res.data?.data || {};
  const resolved = {};
  ids.forEach((id, index) => {
    const english = data[`m${index}`]?.title?.english;
    if (english && !KANA_RE.test(english)) resolved[id] = english;
  });

  if (Object.keys(resolved).length) {
    writeEnglishTitleCache({ ...readEnglishTitleCache(), ...resolved });
  }
  return resolved;
}