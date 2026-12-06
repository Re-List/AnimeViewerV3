// frontend/src/pages/Watch2Gether.jsx
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  deleteRoom,
  getLocalIdentity,
  makeRoomCode,
  normalizeRoomCode,
  readRecentRooms,
} from "../services/partyService";

const CARD = {
  background: "var(--bg-surface)",
  border: "1px solid var(--border-color)",
  borderRadius: "14px",
  padding: "22px",
};

export default function Watch2Gether() {
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState("");
  const [error, setError] = useState("");
  const [identity] = useState(getLocalIdentity);
  const [recent, setRecent] = useState(() => readRecentRooms(identity.id));

  const removeRoom = async (code) => {
    await deleteRoom(code);
    setRecent(readRecentRooms(identity.id));
  };

  const createRoom = () => {
    navigate(`/party/${makeRoomCode()}`);
  };

  const joinRoom = () => {
    const code = normalizeRoomCode(joinCode);
    if (!code) {
      setError("Paste a room link or a code like relist-ab3k9xyz");
      return;
    }
    navigate(`/party/${code}`);
  };

  return (
    <div
      style={{
        background: "var(--bg-primary)",
        color: "var(--text-primary)",
        minHeight: "100vh",
        padding: "34px 28px 70px",
      }}
    >
      <div style={{ maxWidth: "980px", margin: "0 auto" }}>
        <h1 style={{ margin: "0 0 6px", fontSize: "27px", fontWeight: 800 }}>
          <span
            style={{
              background: "var(--brand-gradient)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
              display: "inline-block",
            }}
          >
            Watch 2Gether
          </span>
        </h1>
        <p style={{ margin: "0 0 24px", color: "var(--text-muted)", fontSize: "13.5px", lineHeight: 1.6 }}>
          Open a room, send the link to a friend who also has Re:List, and you both land on the same anime,
          episode and server. You pick a display name on the way in, and room chat is built in.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "18px" }}>
          <div style={CARD}>
            <div style={{ fontSize: "26px", marginBottom: "8px" }}>🍿</div>
            <h2 style={{ margin: "0 0 6px", fontSize: "16px", fontWeight: 700 }}>Start a room</h2>
            <p style={{ margin: "0 0 16px", fontSize: "12.5px", color: "var(--text-muted)", lineHeight: 1.55 }}>
              You pick the anime inside the room, then share the invite link.
            </p>
            <button
              type="button"
              onClick={createRoom}
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "10px",
                border: "none",
                background: "var(--accent-gradient, var(--brand-primary))",
                color: "#ffffff",
                fontSize: "13.5px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Create a room
            </button>
          </div>

          <div style={CARD}>
            <div style={{ fontSize: "26px", marginBottom: "8px" }}>🔗</div>
            <h2 style={{ margin: "0 0 6px", fontSize: "16px", fontWeight: 700 }}>Join a room</h2>
            <p style={{ margin: "0 0 14px", fontSize: "12.5px", color: "var(--text-muted)", lineHeight: 1.55 }}>
              Paste the invite link or the room code you were sent.
            </p>
            <div style={{ display: "flex", gap: "8px" }}>
              <input
                type="text"
                value={joinCode}
                onChange={(event) => {
                  setJoinCode(event.target.value);
                  setError("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") joinRoom();
                }}
                placeholder="relist-ab3k9xyz or a link"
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
                type="button"
                onClick={joinRoom}
                style={{
                  padding: "11px 16px",
                  borderRadius: "9px",
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-surface)",
                  color: "var(--text-primary)",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Join
              </button>
            </div>
            {error && (
              <div style={{ marginTop: "10px", fontSize: "12px", color: "#f87171" }}>{error}</div>
            )}
          </div>
        </div>

        {recent.length > 0 && (
          <div style={{ marginTop: "26px" }}>
            <h2 style={{ margin: "0 0 4px", fontSize: "15px", fontWeight: 700 }}>Recent rooms</h2>
            <p style={{ margin: "0 0 12px", fontSize: "12px", color: "var(--text-muted)" }}>
              A room stays listed here until you delete it with ✕.
            </p>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {recent.map((code) => (
                <div
                  key={code}
                  style={{
                    display: "flex",
                    alignItems: "stretch",
                    borderRadius: "9px",
                    border: "1px solid var(--border-color)",
                    background: "var(--bg-surface)",
                    overflow: "hidden",
                  }}
                >
                  <Link
                    to={`/party/${code}`}
                    style={{
                      padding: "9px 14px",
                      color: "var(--text-primary)",
                      textDecoration: "none",
                      fontSize: "12.5px",
                      fontWeight: 600,
                    }}
                  >
                    🍿 {code}
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeRoom(code)}
                    title={`Delete room ${code}`}
                    aria-label={`Delete room ${code}`}
                    style={{
                      padding: "0 11px",
                      border: "none",
                      borderLeft: "1px solid var(--border-color)",
                      background: "transparent",
                      color: "#f87171",
                      fontSize: "13px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div
          style={{
            marginTop: "28px",
            padding: "14px 16px",
            borderRadius: "12px",
            border: "1px dashed var(--border-color)",
            color: "var(--text-muted)",
            fontSize: "12px",
            lineHeight: 1.6,
          }}
        >
          Rooms talk over a public relay (ntfy.sh) instead of a Re:List server: nothing is stored there, the
          room lives while someone is in it, and the chat is only as private as the invite link. Each person
          plays in their own player — the room keeps the anime, episode, server and chat in sync, announces
          server and sub/dub switches by name, and anyone can drop a “started playing” note in chat. Rooms
          you no longer need can be deleted with the ✕ beside them.
        </div>
      </div>
    </div>
  );
}
