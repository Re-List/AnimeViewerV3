// frontend/src/components/WindowControls.jsx
import { useEffect, useState } from "react";
import { TITLE_BAR_HEIGHT } from "../services/windowState";

function ControlButton({ label, onClick, children, danger = false }) {
  const [hover, setHover] = useState(false);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: "46px",
        height: `${TITLE_BAR_HEIGHT}px`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        border: "none",
        padding: 0,
        background: hover ? (danger ? "#e81123" : "rgba(255, 255, 255, 0.09)") : "transparent",
        color: hover && danger ? "#ffffff" : "var(--text-primary)",
        cursor: "pointer",
        transition: "background 0.12s ease, color 0.12s ease",
        WebkitAppRegion: "no-drag",
      }}
    >
      {children}
    </button>
  );
}

export function WindowControls({ state }) {
  // Hide the bar while a video is in DOM fullscreen as well.
  const [videoFullscreen, setVideoFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setVideoFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  if (!state.available || state.fullscreen || videoFullscreen) return null;

  const api = window.electronAPI;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: `${TITLE_BAR_HEIGHT}px`,
        zIndex: 4000,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        background: "var(--bg-surface)",
        borderBottom: "1px solid var(--border-color)",
        WebkitAppRegion: "drag",
        userSelect: "none",
      }}
    >
      <span
        style={{
          paddingLeft: "14px",
          fontSize: "0.72rem",
          letterSpacing: "0.06em",
          color: "var(--text-muted)",
          fontWeight: 600,
        }}
      >
        Re:List
      </span>

      <div style={{ display: "flex", alignItems: "center" }}>
        <ControlButton label="Minimize" onClick={() => api?.minimizeWindow?.()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <rect x="1" y="4.5" width="8" height="1" fill="currentColor" />
          </svg>
        </ControlButton>

        <ControlButton
          label={state.maximized ? "Restore" : "Maximize"}
          onClick={() => api?.toggleMaximizeWindow?.()}
        >
          {state.maximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor">
              <rect x="1.5" y="3" width="5.5" height="5.5" />
              <path d="M3.5 3V1.5H9V7H7.5" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor">
              <rect x="1.5" y="1.5" width="7" height="7" />
            </svg>
          )}
        </ControlButton>

        <ControlButton label="Close" danger onClick={() => api?.closeWindow?.()}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.2">
            <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" />
          </svg>
        </ControlButton>
      </div>
    </div>
  );
}

export default WindowControls;
