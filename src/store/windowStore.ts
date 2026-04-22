import { create } from "zustand";
import type { WindowState } from "@/lib/types";
import {
  WINDOW_MIN_WIDTH,
  WINDOW_MIN_HEIGHT,
  WINDOW_DEFAULT_WIDTH,
  WINDOW_DEFAULT_HEIGHT,
  TASKBAR_HEIGHT,
} from "@/lib/constants";

interface WindowStore {
  windows: Map<string, WindowState>;
  windowsOrder: string[];
  nextZIndex: number;
  draggingWindow: string | null;
  resizingWindow: string | null;
  resizeEdge: string | null;
  dragStart: { x: number; y: number } | null;
  windowStart: { x: number; y: number; width: number; height: number } | null;
  snapRegion: "left" | "right" | "top" | null;

  createWindow: (
    appType: string,
    options?: Partial<{
      title: string;
      x: number;
      y: number;
      width: number;
      height: number;
      processId: number;
      state: Record<string, unknown>;
    }>
  ) => string;
  openWindow: (
    options: Partial<{
      appType: string;
      title: string;
      initialFile: { path: string; name: string };
    }>
  ) => string;
  closeWindow: (id: string) => void;
  focusWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  maximizeWindow: (id: string) => void;
  restoreWindow: (id: string) => void;
  moveWindow: (id: string, x: number, y: number) => void;
  resizeWindow: (id: string, width: number, height: number) => void;
  updateWindowState: (id: string, state: Record<string, unknown>) => void;
  setDragging: (id: string | null, startX?: number, startY?: number, windowX?: number, windowY?: number) => void;
  setResizing: (id: string | null, edge?: string, startX?: number, startY?: number, windowX?: number, windowY?: number, width?: number, height?: number) => void;
  handleDragMove: (clientX: number, clientY: number, screenWidth: number, screenHeight: number) => void;
  handleResizeMove: (clientX: number, clientY: number) => void;
  endDragOrResize: () => void;
  getWindow: (id: string) => WindowState | undefined;
  getTopWindow: () => WindowState | undefined;
  getVisibleWindows: () => WindowState[];
}

export const useWindowStore = create<WindowStore>((set, get) => ({
  windows: new Map(),
  windowsOrder: [],
  nextZIndex: 100,
  draggingWindow: null,
  resizingWindow: null,
  resizeEdge: null,
  dragStart: null,
  windowStart: null,
  snapRegion: null,

  createWindow: (appType, options = {}) => {
    const id = `window-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const { windows, windowsOrder, nextZIndex } = get();

    const screenWidth = typeof globalThis.window !== "undefined" ? globalThis.window.innerWidth : 1920;
    const screenHeight = typeof globalThis.window !== "undefined" ? globalThis.window.innerHeight - TASKBAR_HEIGHT : 1040;

    const width = options.width || WINDOW_DEFAULT_WIDTH;
    const height = options.height || WINDOW_DEFAULT_HEIGHT;
    
    const existingWindows = windows.size;
    const offset = (existingWindows % 5) * 30;

    const x = options.x ?? Math.max(0, (screenWidth - width) / 2 + offset);
    const y = options.y ?? Math.max(0, (screenHeight - height) / 2 + offset);

    const newWindow: WindowState = {
      id,
      title: options.title || appType,
      x,
      y,
      width,
      height,
      minWidth: WINDOW_MIN_WIDTH,
      minHeight: WINDOW_MIN_HEIGHT,
      zIndex: nextZIndex,
      isMinimized: false,
      isMaximized: false,
      processId: options.processId || null,
      appType,
      state: options.state || {},
    };

    set((state) => ({
      windows: new Map(state.windows).set(id, newWindow),
      windowsOrder: [...state.windowsOrder, id],
      nextZIndex: state.nextZIndex + 1,
    }));

    return id;
  },

  openWindow: (options = {}) => {
    const { createWindow } = get();
    const appType = options.appType || "terminal";
    const state = options.initialFile ? { initialFile: options.initialFile } : {};
    return createWindow(appType, {
      title: options.title || appType,
      state,
    });
  },

  closeWindow: (id) => {
    set((state) => {
      const newWindows = new Map(state.windows);
      newWindows.delete(id);
      return {
        windows: newWindows,
        windowsOrder: state.windowsOrder.filter((w) => w !== id),
      };
    });
  },

  focusWindow: (id) => {
    const { windows, nextZIndex } = get();
    const window = windows.get(id);
    if (!window) return;

    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win) {
        win.zIndex = state.nextZIndex;
        win.isMinimized = false;
      }
      return {
        windows: newWindows,
        nextZIndex: state.nextZIndex + 1,
        windowsOrder: [...state.windowsOrder.filter((w) => w !== id), id],
      };
    });
  },

  minimizeWindow: (id) => {
    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win) {
        win.isMinimized = true;
      }
      return { windows: newWindows };
    });
  },

  maximizeWindow: (id) => {
    const { windows } = get();
    const win = windows.get(id);
    if (!win) return;

    const screenWidth = typeof globalThis.window !== "undefined" ? globalThis.window.innerWidth : 1920;
    const screenHeight = typeof globalThis.window !== "undefined" ? globalThis.window.innerHeight - TASKBAR_HEIGHT : 1040;

    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win) {
        if (win.isMaximized) {
          win.isMaximized = false;
        } else {
          win.state = {
            ...win.state,
            _restoreX: win.x,
            _restoreY: win.y,
            _restoreWidth: win.width,
            _restoreHeight: win.height,
          };
          win.x = 0;
          win.y = 0;
          win.width = screenWidth;
          win.height = screenHeight;
          win.isMaximized = true;
        }
      }
      return { windows: newWindows };
    });
  },

  restoreWindow: (id) => {
    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win && win.isMaximized) {
        win.x = (win.state._restoreX as number) || 0;
        win.y = (win.state._restoreY as number) || 0;
        win.width = (win.state._restoreWidth as number) || WINDOW_DEFAULT_WIDTH;
        win.height = (win.state._restoreHeight as number) || WINDOW_DEFAULT_HEIGHT;
        win.isMaximized = false;
      }
      return { windows: newWindows };
    });
  },

  moveWindow: (id, x, y) => {
    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win && !win.isMaximized) {
        win.x = x;
        win.y = y;
      }
      return { windows: newWindows };
    });
  },

  resizeWindow: (id, width, height) => {
    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(id);
      if (win && !win.isMaximized) {
        win.width = Math.max(win.minWidth, width);
        win.height = Math.max(win.minHeight, height);
      }
      return { windows: newWindows };
    });
  },

  updateWindowState: (id, state) => {
    set((s) => {
      const newWindows = new Map(s.windows);
      const win = newWindows.get(id);
      if (win) {
        win.state = { ...win.state, ...state };
      }
      return { windows: newWindows };
    });
  },

  setDragging: (id, startX, startY, windowX, windowY) => {
    if (id) {
      const { windows } = get();
      const window = windows.get(id);
      if (window) {
        set({
          draggingWindow: id,
          dragStart: { x: startX || 0, y: startY || 0 },
          windowStart: {
            x: windowX ?? window.x,
            y: windowY ?? window.y,
            width: window.width,
            height: window.height,
          },
          snapRegion: null,
        });
      }
    } else {
      set({
        draggingWindow: null,
        dragStart: null,
        windowStart: null,
        snapRegion: null,
      });
    }
  },

  setResizing: (id, edge, startX, startY, windowX, windowY, width, height) => {
    if (id) {
      const { windows } = get();
      const window = windows.get(id);
      if (window) {
        set({
          resizingWindow: id,
          resizeEdge: edge || null,
          dragStart: { x: startX || 0, y: startY || 0 },
          windowStart: {
            x: windowX ?? window.x,
            y: windowY ?? window.y,
            width: width ?? window.width,
            height: height ?? window.height,
          },
        });
      }
    } else {
      set({
        resizingWindow: null,
        resizeEdge: null,
        dragStart: null,
        windowStart: null,
      });
    }
  },

  handleDragMove: (clientX, clientY, screenWidth, screenHeight) => {
    const { draggingWindow, dragStart, windowStart } = get();
    if (!draggingWindow || !dragStart || !windowStart) return;

    const deltaX = clientX - dragStart.x;
    const deltaY = clientY - dragStart.y;

    let newX = windowStart.x + deltaX;
    let newY = windowStart.y + deltaY;
    let snapRegion: "left" | "right" | "top" | null = null;

    const snapThreshold = 20;

    if (newX <= snapThreshold && newX >= -snapThreshold) {
      snapRegion = "left";
    } else if (newX + windowStart.width >= screenWidth - snapThreshold) {
      snapRegion = "right";
    } else if (newY <= snapThreshold && newY >= -snapThreshold) {
      snapRegion = "top";
    }

    set({ snapRegion });

    if (snapRegion) {
      return;
    }

    newX = Math.max(0, Math.min(screenWidth - 100, newX));
    newY = Math.max(0, Math.min(screenHeight - 50, newY));

    get().moveWindow(draggingWindow, newX, newY);
  },

  handleResizeMove: (clientX, clientY) => {
    const { resizingWindow, resizeEdge, dragStart, windowStart } = get();
    if (!resizingWindow || !resizeEdge || !dragStart || !windowStart) return;

    const deltaX = clientX - dragStart.x;
    const deltaY = clientY - dragStart.y;

    let newX = windowStart.x;
    let newY = windowStart.y;
    let newWidth = windowStart.width;
    let newHeight = windowStart.height;

    const { windows } = get();
    const window = windows.get(resizingWindow);
    if (!window) return;

    if (resizeEdge.includes("e")) {
      newWidth = Math.max(window.minWidth, windowStart.width + deltaX);
    }
    if (resizeEdge.includes("w")) {
      newWidth = Math.max(window.minWidth, windowStart.width - deltaX);
      newX = windowStart.x + (windowStart.width - newWidth);
    }
    if (resizeEdge.includes("s")) {
      newHeight = Math.max(window.minHeight, windowStart.height + deltaY);
    }
    if (resizeEdge.includes("n")) {
      newHeight = Math.max(window.minHeight, windowStart.height - deltaY);
      newY = windowStart.y + (windowStart.height - newHeight);
    }

    set((state) => {
      const newWindows = new Map(state.windows);
      const win = newWindows.get(resizingWindow);
      if (win) {
        win.x = newX;
        win.y = newY;
        win.width = newWidth;
        win.height = newHeight;
      }
      return { windows: newWindows };
    });
  },

  endDragOrResize: () => {
    const { draggingWindow, snapRegion, windowStart } = get();
    
    if (draggingWindow && snapRegion) {
      const screenWidth = typeof window !== "undefined" ? window.innerWidth : 1920;
      const screenHeight = typeof window !== "undefined" ? window.innerHeight - TASKBAR_HEIGHT : 1040;

      set((state) => {
        const newWindows = new Map(state.windows);
        const win = newWindows.get(draggingWindow);
        if (win && windowStart) {
          win.state = {
            ...win.state,
            _restoreX: windowStart.x,
            _restoreY: windowStart.y,
            _restoreWidth: windowStart.width,
            _restoreHeight: windowStart.height,
          };

          if (snapRegion === "left") {
            win.x = 0;
            win.y = 0;
            win.width = Math.floor(screenWidth / 2);
            win.height = screenHeight;
          } else if (snapRegion === "right") {
            win.x = Math.floor(screenWidth / 2);
            win.y = 0;
            win.width = Math.floor(screenWidth / 2);
            win.height = screenHeight;
          } else if (snapRegion === "top") {
            win.x = 0;
            win.y = 0;
            win.width = screenWidth;
            win.height = screenHeight;
            win.isMaximized = true;
          }
        }
        return {
          windows: newWindows,
          draggingWindow: null,
          resizingWindow: null,
          resizeEdge: null,
          dragStart: null,
          windowStart: null,
          snapRegion: null,
        };
      });
    } else {
      set({
        draggingWindow: null,
        resizingWindow: null,
        resizeEdge: null,
        dragStart: null,
        windowStart: null,
        snapRegion: null,
      });
    }
  },

  getWindow: (id) => get().windows.get(id),

  getTopWindow: () => {
    const { windows, windowsOrder } = get();
    for (let i = windowsOrder.length - 1; i >= 0; i--) {
      const win = windows.get(windowsOrder[i]);
      if (win && !win.isMinimized) {
        return win;
      }
    }
    return undefined;
  },

  getVisibleWindows: () => {
    const { windows } = get();
    return Array.from(windows.values()).filter((w) => !w.isMinimized);
  },
}));
