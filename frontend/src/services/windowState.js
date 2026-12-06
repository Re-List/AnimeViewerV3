// frontend/src/services/windowState.js
// Shared window chrome state for the frameless window: the renderer draws its
// own title bar, so both App and the title bar need the same state and height.
import { useEffect, useState } from "react";

export const TITLE_BAR_HEIGHT = 34;

// The window starts fullscreen (the main process decides). State is mirrored
// here so the buttons only exist while the window is in normal/maximized mode.
export function useWindowState() {
  const [state, setState] = useState({
    available: false,
    fullscreen: true,
    maximized: false,
  });

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onWindowState) return undefined;

    let alive = true;
    Promise.resolve(api.getWindowState?.())
      .then((next) => {
        if (alive && next) setState({ ...next, available: true });
      })
      .catch(() => {});

    const off = api.onWindowState((next) => {
      if (next) setState({ ...next, available: true });
    });

    return () => {
      alive = false;
      if (typeof off === "function") off();
    };
  }, []);

  return state;
}
