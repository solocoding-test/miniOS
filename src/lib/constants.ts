export const TIME_SLICE_MS = 100;
export const MAX_PID = 65535;
export const INIT_PID = 1;
export const SHELL_PID = 2;

export const DEFAULT_BLOCK_SIZE = 4096;
export const TOTAL_BLOCKS = 1024;
export const ROOT_INO = 1;

export const DEFAULT_PERMISSIONS = 0o644;
export const DEFAULT_DIR_PERMISSIONS = 0o755;

export const DEFAULT_UID = "root";
export const DEFAULT_GID = "root";

export const DEFAULT_ENV: Record<string, string> = {
  PATH: "/bin:/usr/bin",
  HOME: "/root",
  USER: "root",
  SHELL: "/bin/bash",
  PWD: "/",
  TERM: "xterm-256color",
  LANG: "en_US.UTF-8",
};

export const DEFAULT_SETTINGS: import("./types").DesktopSettings = {
  wallpaper: {
    type: "gradient",
    color: "#1e3a5f",
    gradient: {
      start: "#1e3a5f",
      end: "#0d1b2a",
      angle: 135,
    },
  },
  shell: {
    prompt: "\\u@\\h:\\w\\$ ",
    historySize: 1000,
  },
  terminal: {
    fontSize: 14,
    fontFamily: "monospace",
    cursorBlink: true,
  },
};

export const WINDOW_MIN_WIDTH = 300;
export const WINDOW_MIN_HEIGHT = 200;
export const WINDOW_DEFAULT_WIDTH = 800;
export const WINDOW_DEFAULT_HEIGHT = 500;

export const TASKBAR_HEIGHT = 40;
