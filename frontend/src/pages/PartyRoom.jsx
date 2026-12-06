// frontend/src/pages/PartyRoom.jsx
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAnimeDetails, getEpisodeCount, searchAnime } from "../services/animeService";
import { PLAYER_SOURCES } from "../services/playerSources";
import {
  announce,
  announceStart,
  deleteRoom,
  getLocalIdentity,
  joinParty,
  leaveParty,
  normalizeRoomCode,
  roomLink,
  sendChat,
  setLocalIdentityName,
  updateRoom,
  useParty,
} from "../services/partyService";

function formatClock(value) {
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function Avatar({ name, avatar, size = 28 }) {
  const initials = (name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  if (avatar) {
    return (
      <img
        src={avatar}
        alt={name}
        referrerPolicy="no-referrer"
        title={name}
        style={{ width: `${size}px`, height: `${size}px`, borderRadius: "50%", objectFit: "cover", display: "block" }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      title={name}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--accent-gradient, var(--brand-primary))",
        color: "#ffffff",
        fontSize: `${Math.round(size / 2.6)}px`,
        fontWeight: 800,
      }}
    >
      {initials || "?"}
    </span>
  );
}

export default function PartyRoom() {
  const { code: routeCode } = useParams();
  const navigate = useNavigate();
  const party = useParty();
  const [identity, setIdentity] = useState(getLocalIdentity);
  const [nameDraft, setNameDraft] = useState("");

  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const iframeRef = useRef(null);
  const chatEndRef = useRef(null);

  const normalized = normalizeRoomCode(routeCode);
  const room = party.room;
  const link = roomLink(party.code || normalized || "");

  useEffect(() => {
    if (!normalized || !identity.named) return;
    if (party.code === normalized) return;
    try {
      joinParty(normalized, identity);
    } catch (error) {
      // joinParty only refuses an invalid code, which the room view reports;
      // log instead of re-rendering.
      console.warn("[party] could not join:", error?.message || error);
    }
  }, [normalized, party.code, identity]);

  useEffect(() => () => leaveParty({ forget: false }), []);

  useEffect(() => {
    if (!chatEndRef.current) return;
    chatEndRef.current.scrollIntoView({ block: "end" });
  }, [party.messages.length]);

  const sources = PLAYER_SOURCES;
  const sourceIndex = Math.min(Math.max(Number(room?.sourceIndex) || 0, 0), sources.length - 1);
  const episode = Math.max(1, Number(room?.episode) || 1);
  const lang = room?.lang === "dub" ? "dub" : "sub";
  const totalEpisodes = Number(room?.totalEpisodes) || 0;

  const embedUrl = useMemo(() => {
    if (!room?.animeId) return null;
    try {
      return sources[sourceIndex].build(
        { mal: String(room.animeId), anilist: room.anilistId || null },
        episode,
        lang
      );
    } catch {
      return null;
    }
  }, [room?.animeId, room?.anilistId, episode, lang, sourceIndex, sources]);

  const runSearch = async (event) => {
    if (event) event.preventDefault();
    const text = query.trim();
    if (text.length < 3) {
      setNotice("Type at least three letters to search");
      return;
    }
    setSearching(true);
    setNotice("");
    try {
      const list = await searchAnime(text);
      setResults(Array.isArray(list) ? list.slice(0, 9) : []);
      if (!list?.length) setNotice("No titles found for that search");
    } catch (error) {
      setNotice(error.message || "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const pickAnime = async (item) => {
    const malId = item?.mal_id || item?.id;
    if (!malId) return;
    setSearching(true);
    setNotice("");
    try {
      const details = await getAnimeDetails(malId);
      const title =
        details?.title_english || details?.title || item?.title_english || item?.title || "Unknown";
      updateRoom({
        animeId: malId,
        animeTitle: title,
        animeImage:
          details?.images?.jpg?.large_image_url ||
          details?.images?.jpg?.image_url ||
          item?.image ||
          "",
        anilistId: details?.anilist_id || item?.anilist_id || null,
        totalEpisodes: getEpisodeCount(details) || getEpisodeCount(item) || 0,
        episode: 1,
        sourceIndex: 0,
      });
      setResults([]);
      setQuery("");
    } catch (error) {
      setNotice(error.message || "Could not load that title");
    } finally {
      setSearching(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setNotice(`Copy this link: ${link}`);
    }
  };

  const handleLeave = () => {
    leaveParty({ forget: false });
    navigate("/watch2gether");
  };

  const handleDelete = () => {
    const target = party.code || normalized;
    if (!target) return;
    const confirmed = window.confirm(
      "Delete this room? It leaves your recent rooms and reopens empty for everyone who still has the link."
    );
    if (!confirmed) return;
    deleteRoom(target);
    navigate("/watch2gether");
  };

  const changeServer = (index) => {
    updateRoom({ sourceIndex: index });
    announce(`${identity.name} switched the server to ${sources[index]?.name || "another server"}`);
  };

  const changeLang = (value) => {
    updateRoom({ lang: value });
    announce(`${identity.name} switched to ${value === "dub" ? "Dub" : "Sub"}`);
  };

  const saveName = (event) => {
    event.preventDefault();
    if (!nameDraft.trim()) return;
    setIdentity(setLocalIdentityName(nameDraft));
  };

  const handleFullscreen = () => {
    const element = iframeRef.current;
    if (!element) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      element.requestFullscreen?.();
    }
  };

  const panel = {
    background: "var(--bg-surface)",
    border: "1px solid var(--border-color)",
    borderRadius: "12px",
  };

  if (!identity.named) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg-primary)",
          color: "var(--text-primary)",
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-start",
          padding: "70px 20px",
        }}
      >
        <form onSubmit={saveName} style={{ ...panel, width: "100%", maxWidth: "420px", padding: "24px" }}>
          <h1 style={{ margin: "0 0 6px", fontSize: "20px", fontWeight: 800 }}>What should we call you?</h1>
          <p style={{ margin: "0 0 16px", fontSize: "12.5px", lineHeight: 1.6, color: "var(--text-muted)" }}>
            Your name is what everyone else in the room sees next to your messages and changes.
          </p>
          <input
            type="text"
            autoFocus
            value={nameDraft}
            maxLength={24}
            onChange={(event) => setNameDraft(event.target.value)}
            placeholder="Your name"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "11px 12px",
              borderRadius: "9px",
              border: "1px solid var(--border-color)",
              background: "var(--bg-primary)",
              color: "var(--text-primary)",
              fontSize: "13px",
              outline: "none",
            }}
          />
          <button
            type="submit"
            disabled={!nameDraft.trim()}
            style={{
              width: "100%",
              marginTop: "12px",
              padding: "12px",
              borderRadius: "10px",
              border: "none",
              background: "var(--accent-gradient, var(--brand-primary))",
              color: "#ffffff",
              fontSize: "13.5px",
              fontWeight: 700,
              cursor: nameDraft.trim() ? "pointer" : "not-allowed",
              opacity: nameDraft.trim() ? 1 : 0.6,
            }}
          >
            Join room
          </button>
          <Link
            to="/watch2gether"
            style={{
              display: "inline-block",
              marginTop: "14px",
              fontSize: "12px",
              color: "var(--text-muted)",
              textDecoration: "none",
            }}
          >
            ← Back to rooms
          </Link>
        </form>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-primary)", color: "var(--text-primary)", display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "14px",
          flexWrap: "wrap",
          padding: "12px 18px",
          borderBottom: "1px solid var(--border-color)",
          background: "var(--bg-surface)",
        }}
      >
        <Link
          to="/watch2gether"
          onClick={() => leaveParty({ forget: false })}
          style={{ color: "var(--text-muted)", textDecoration: "none", fontSize: "13px", fontWeight: 600 }}
        >
          ← Rooms
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>Room</span>
          <code
            style={{
              padding: "3px 8px",
              borderRadius: "6px",
              background: "var(--bg-primary)",
              border: "1px solid var(--border-color)",
              fontSize: "12.5px",
              fontWeight: 700,
            }}
          >
            {party.code || normalized}
          </code>
          <span
            title={party.status}
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background:
                party.status === "live"
                  ? "#34d399"
                  : party.status === "reconnecting"
                  ? "#fbbf24"
                  : "var(--text-muted)",
            }}
          />
        </div>

        <button
          type="button"
          onClick={copyLink}
          style={{
            padding: "7px 13px",
            borderRadius: "8px",
            border: "1px solid var(--border-color)",
            background: "var(--bg-primary)",
            color: "var(--text-primary)",
            fontSize: "12.5px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {copied ? "Link copied ✓" : "Copy invite link"}
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginLeft: "auto" }}>
          {party.members.map((member) => (
            <div key={member.id} title={member.self ? `${member.name} (you)` : member.name}>
              <Avatar name={member.name} avatar={member.avatar} size={28} />
            </div>
          ))}
          <span style={{ fontSize: "12px", color: "var(--text-muted)", marginLeft: "4px" }}>
            {party.members.length}/∞
          </span>
        </div>

        <button
          type="button"
          onClick={handleLeave}
          style={{
            padding: "7px 13px",
            borderRadius: "8px",
            border: "1px solid var(--border-color)",
            background: "transparent",
            color: "var(--text-muted)",
            fontSize: "12.5px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Leave
        </button>

        <button
          type="button"
          onClick={handleDelete}
          style={{
            padding: "7px 13px",
            borderRadius: "8px",
            border: "1px solid #7f1d1d",
            background: "transparent",
            color: "#f87171",
            fontSize: "12.5px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Delete room
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: "9px 18px",
            background: "rgba(245, 158, 11, 0.12)",
            borderBottom: "1px solid rgba(245, 158, 11, 0.4)",
            color: "var(--text-primary)",
            fontSize: "12.5px",
          }}
        >
          {notice}
        </div>
      )}

      <div style={{ flex: 1, display: "flex", flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 620px", minWidth: 0, padding: "16px" }}>
          {!room?.animeId ? (
            <div style={{ ...panel, padding: "26px", maxWidth: "620px", margin: "30px auto" }}>
              <h2 style={{ margin: "0 0 6px", fontSize: "17px", fontWeight: 800 }}>What are we watching?</h2>
              <p style={{ margin: "0 0 16px", fontSize: "12.5px", color: "var(--text-muted)", lineHeight: 1.55 }}>
                Pick a title once and everyone in the room jumps to it.
              </p>
              <form onSubmit={runSearch} style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search anime…"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: "11px 12px",
                    borderRadius: "9px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    fontSize: "13px",
                    outline: "none",
                  }}
                />
                <button
                  type="submit"
                  disabled={searching}
                  style={{
                    padding: "11px 18px",
                    borderRadius: "9px",
                    border: "none",
                    background: "var(--accent-gradient, var(--brand-primary))",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: searching ? "progress" : "pointer",
                  }}
                >
                  {searching ? "…" : "Search"}
                </button>
              </form>

              {results.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", gap: "12px", marginTop: "18px" }}>
                  {results.map((item) => (
                    <button
                      key={item.mal_id || item.id}
                      type="button"
                      onClick={() => pickAnime(item)}
                      style={{
                        padding: 0,
                        border: "1px solid var(--border-color)",
                        borderRadius: "10px",
                        background: "var(--bg-primary)",
                        overflow: "hidden",
                        cursor: "pointer",
                        textAlign: "left",
                        color: "var(--text-primary)",
                      }}
                    >
                      <img
                        src={item.image || item.images?.jpg?.image_url || ""}
                        alt=""
                        referrerPolicy="no-referrer"
                        style={{ width: "100%", height: "150px", objectFit: "cover", display: "block", background: "var(--bg-surface)" }}
                      />
                      <span
                        style={{
                          display: "block",
                          padding: "8px",
                          fontSize: "11.5px",
                          fontWeight: 600,
                          lineHeight: 1.35,
                          maxHeight: "52px",
                          overflow: "hidden",
                        }}
                      >
                        {item.title_english || item.title}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "12px" }}>
                <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 800, minWidth: 0 }}>
                  {room.animeTitle || "Episode"} <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>· EP {episode}</span>
                </h2>
                <Link
                  to={`/watch/${room.animeId}/${episode}`}
                  style={{ marginLeft: "auto", fontSize: "12px", color: "var(--accent-color)", fontWeight: 600, textDecoration: "none" }}
                >
                  Open in full player ↗
                </Link>
              </div>

              <div style={{ position: "relative", background: "#000", borderRadius: "12px", overflow: "hidden", border: "1px solid var(--border-color)" }}>
                {embedUrl ? (
                  <iframe
                    key={embedUrl}
                    ref={iframeRef}
                    src={embedUrl}
                    title={`${room.animeTitle || "Episode"} ${episode}`}
                    allowFullScreen
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    referrerPolicy="no-referrer"
                    style={{ width: "100%", height: "min(62vh, 560px)", border: "none", display: "block", background: "#000" }}
                  />
                ) : (
                  <div style={{ height: "min(52vh, 440px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px", color: "var(--text-muted)", fontSize: "13px" }}>
                    <span style={{ fontSize: "26px" }}>🛰️</span>
                    This server needs the AniList id for that title. Pick another server.
                  </div>
                )}

              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginTop: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    onClick={() => updateRoom({ episode: Math.max(1, episode - 1) })}
                    disabled={episode <= 1}
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color)",
                      background: "var(--bg-surface)",
                      color: "var(--text-primary)",
                      cursor: episode <= 1 ? "not-allowed" : "pointer",
                      opacity: episode <= 1 ? 0.5 : 1,
                    }}
                  >
                    ‹
                  </button>
                  <span style={{ fontSize: "12.5px", color: "var(--text-muted)", minWidth: "92px", textAlign: "center" }}>
                    EP {episode}
                    {totalEpisodes > 0 ? ` / ${totalEpisodes}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateRoom({ episode: episode + 1 })}
                    disabled={totalEpisodes > 0 && episode >= totalEpisodes}
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-color)",
                      background: "var(--bg-surface)",
                      color: "var(--text-primary)",
                      cursor: "pointer",
                    }}
                  >
                    ›
                  </button>
                </div>

                <select
                  value={sourceIndex}
                  onChange={(event) => changeServer(Number(event.target.value))}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: "12.5px",
                    outline: "none",
                  }}
                >
                  {sources.map((source, index) => (
                    <option key={source.name} value={index}>
                      {source.name}
                    </option>
                  ))}
                </select>

                <select
                  value={lang}
                  onChange={(event) => changeLang(event.target.value)}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: "12.5px",
                    outline: "none",
                  }}
                >
                  <option value="sub">Sub</option>
                  <option value="dub">Dub</option>
                </select>

                <button
                  type="button"
                  onClick={() => announceStart(episode)}
                  style={{
                    padding: "9px 15px",
                    borderRadius: "8px",
                    border: "none",
                    background: "var(--accent-gradient, var(--brand-primary))",
                    color: "#ffffff",
                    fontSize: "12.5px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  ▶ I'm starting EP {episode}
                </button>

                <button
                  type="button"
                  onClick={handleFullscreen}
                  style={{
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  ⛶ Fullscreen
                </button>

                <button
                  type="button"
                  onClick={() => {
                    updateRoom({ animeId: null, animeTitle: null, animeImage: null, anilistId: null, totalEpisodes: 0, episode: 1 });
                  }}
                  style={{
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-color)",
                    background: "transparent",
                    color: "var(--text-muted)",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  Change title
                </button>
              </div>
            </div>
          )}
        </div>

        <aside
          style={{
            width: "340px",
            flex: "0 0 340px",
            borderLeft: "1px solid var(--border-color)",
            background: "var(--bg-surface)",
            display: "flex",
            flexDirection: "column",
            maxHeight: "calc(100vh - 62px)",
            position: "sticky",
            top: 0,
          }}
        >
          <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--border-color)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "13px", fontWeight: 700 }}>Room chat</span>
            <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>{party.members.length} watching</span>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: "10px" }}>
            {party.messages.length === 0 && (
              <div style={{ color: "var(--text-muted)", fontSize: "12.5px", lineHeight: 1.6, textAlign: "center", marginTop: "20px" }}>
                Say hi 👋
                <br />
                Messages reach everyone in this room.
              </div>
            )}

            {party.messages.map((message) =>
              message.kind === "notice" ? (
                <div
                  key={message.id}
                  style={{
                    textAlign: "center",
                    padding: "2px 4px",
                    fontSize: "11.5px",
                    lineHeight: 1.5,
                    color: "var(--text-muted)",
                  }}
                >
                  {message.text}
                </div>
              ) : (
                <div key={message.id} style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                <Avatar name={message.name} avatar={message.avatar} size={26} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: "6px" }}>
                    <span
                      style={{
                        fontSize: "12px",
                        fontWeight: 700,
                        color: message.mine ? "var(--accent-color)" : "var(--text-primary)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: "180px",
                      }}
                    >
                      {message.mine ? "You" : message.name}
                    </span>
                    <span style={{ fontSize: "10.5px", color: "var(--text-muted)" }}>{formatClock(message.at)}</span>
                  </div>
                  <div
                    style={{
                      marginTop: "2px",
                      padding: "8px 10px",
                      borderRadius: "10px",
                      background: message.mine ? "var(--accent-strong, var(--bg-primary))" : "var(--bg-primary)",
                      border: "1px solid var(--border-color)",
                      color: message.mine ? "var(--on-accent, var(--text-primary))" : "var(--text-primary)",
                      fontSize: "12.5px",
                      lineHeight: 1.45,
                      wordBreak: "break-word",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {message.text}
                  </div>
                </div>
              </div>
              )
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              sendChat(draft);
              setDraft("");
            }}
            style={{ padding: "10px 12px", borderTop: "1px solid var(--border-color)", display: "flex", gap: "8px" }}
          >
            <input
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Message the room…"
              maxLength={500}
              style={{
                flex: 1,
                minWidth: 0,
                padding: "10px 11px",
                borderRadius: "9px",
                border: "1px solid var(--border-color)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: "12.5px",
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              style={{
                padding: "10px 14px",
                borderRadius: "9px",
                border: "none",
                background: "var(--accent-gradient, var(--brand-primary))",
                color: "#ffffff",
                fontSize: "12.5px",
                fontWeight: 700,
                cursor: draft.trim() ? "pointer" : "not-allowed",
                opacity: draft.trim() ? 1 : 0.55,
              }}
            >
              Send
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
