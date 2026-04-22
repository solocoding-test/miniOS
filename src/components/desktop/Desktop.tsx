"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useProcessStore } from "@/store/processStore";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { useSettingsStore } from "@/store/settingsStore";
import { useWindowStore } from "@/store/windowStore";
import { BIOSScreen } from "./BIOSScreen";
import { Taskbar } from "./Taskbar";
import { Window } from "./Window";
import { ContextMenu } from "./ContextMenu";
import { TASKBAR_HEIGHT } from "@/lib/constants";

export function Desktop() {
  const [booted, setBooted] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const desktopRef = useRef<HTMLDivElement>(null);

  const { init: initProcesses, tick, setOnContextSwitch } = useProcessStore();
  const { init: initFileSystem } = useFileSystemStore();
  const { init: initSettings, settings } = useSettingsStore();
  const { windows, getVisibleWindows } = useWindowStore();

  const [isContextSwitching, setIsContextSwitching] = useState(false);

  useEffect(() => {
    const boot = async () => {
      try {
        initSettings();
        initProcesses();
        await initFileSystem();
        
        setTimeout(() => {
          setBooted(true);
        }, 2500);
      } catch (e) {
        console.error("Boot failed:", e);
        setBooted(true);
      }
    };

    boot();
  }, []);

  useEffect(() => {
    if (!booted) return;

    setOnContextSwitch(() => {
      setIsContextSwitching(true);
      setTimeout(() => setIsContextSwitching(false), 50);
    });

    const interval = setInterval(() => {
      tick();
    }, 100);

    return () => clearInterval(interval);
  }, [booted, tick, setOnContextSwitch]);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (contextMenu && e.target === desktopRef.current) {
      setContextMenu(null);
    }
  }, [contextMenu]);

  const getWallpaperStyle = () => {
    const wp = settings.wallpaper;
    if (wp.type === "gradient" && wp.gradient) {
      return {
        background: `linear-gradient(${wp.gradient.angle}deg, ${wp.gradient.start}, ${wp.gradient.end})`,
      };
    }
    return {
      background: wp.color,
    };
  };

  if (!booted) {
    return <BIOSScreen />;
  }

  const visibleWindows = getVisibleWindows();

  return (
    <div
      ref={desktopRef}
      className="relative w-screen h-screen overflow-hidden select-none"
      style={getWallpaperStyle()}
      onContextMenu={handleContextMenu}
      onClick={handleClick}
    >
      <div
        className={`absolute inset-0 transition-opacity duration-50 pointer-events-none ${
          isContextSwitching ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background: "radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%)",
        }}
      />

      {visibleWindows.map((window) => (
        <Window key={window.id} window={window} />
      ))}

      <ContextMenu
        position={contextMenu}
        onClose={() => setContextMenu(null)}
      />

      <Taskbar />
    </div>
  );
}

export default Desktop;
