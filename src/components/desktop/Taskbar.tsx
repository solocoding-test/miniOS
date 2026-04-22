"use client";

import { useState, useEffect, useRef } from "react";
import { useWindowStore } from "@/store/windowStore";
import { TASKBAR_HEIGHT } from "@/lib/constants";

export function Taskbar() {
  const { windows, focusWindow, openWindow } = useWindowStore();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showStartMenu, setShowStartMenu] = useState(false);
  const startMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (startMenuRef.current && !startMenuRef.current.contains(e.target as Node)) {
        setShowStartMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };

  const formatDate = (date: Date) => {
    return date.toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  };

  const visibleWindows = windows.filter((w) => !w.isMinimized);

  const appLaunchers = [
    {
      name: "Terminal",
      icon: "💻",
      appType: "terminal" as const,
      title: "Terminal",
    },
    {
      name: "File Manager",
      icon: "📁",
      appType: "file-manager" as const,
      title: "Files",
    },
    {
      name: "Text Editor",
      icon: "📝",
      appType: "text-editor" as const,
      title: "Text Editor",
    },
    {
      name: "System Monitor",
      icon: "📊",
      appType: "system-monitor" as const,
      title: "System Monitor",
    },
    {
      name: "Settings",
      icon: "⚙️",
      appType: "settings" as const,
      title: "Settings",
    },
  ];

  return (
    <div
      className="fixed bottom-0 left-0 right-0 flex items-center justify-between px-2 bg-gray-800/95 backdrop-blur border-t border-gray-700 z-50"
      style={{ height: TASKBAR_HEIGHT }}
    >
      <div className="flex items-center gap-1">
        <div className="relative" ref={startMenuRef}>
          <button
            className={`flex items-center gap-2 px-3 py-1.5 rounded transition-colors ${
              showStartMenu
                ? "bg-blue-600 text-white"
                : "bg-gray-700 hover:bg-gray-600 text-gray-200"
            }`}
            onClick={() => setShowStartMenu(!showStartMenu)}
          >
            <span className="text-lg">🖥️</span>
            <span className="text-sm font-medium">MiniOS</span>
          </button>

          {showStartMenu && (
            <div className="absolute bottom-full left-0 mb-1 w-64 bg-gray-800 border border-gray-600 rounded-lg shadow-2xl overflow-hidden">
              <div className="p-3 border-b border-gray-700 bg-gray-700/50">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gray-600 rounded-full flex items-center justify-center text-xl">
                    👤
                  </div>
                  <div>
                    <div className="text-sm font-medium text-white">root</div>
                    <div className="text-xs text-gray-400">Administrator</div>
                  </div>
                </div>
              </div>

              <div className="p-2 max-h-80 overflow-y-auto">
                <div className="text-xs text-gray-500 px-2 py-1 uppercase tracking-wider">
                  Applications
                </div>
                {appLaunchers.map((app) => (
                  <button
                    key={app.name}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded hover:bg-gray-700 text-left transition-colors"
                    onClick={() => {
                      openWindow({
                        appType: app.appType,
                        title: app.title,
                      });
                      setShowStartMenu(false);
                    }}
                  >
                    <span className="text-xl">{app.icon}</span>
                    <span className="text-sm text-gray-200">{app.name}</span>
                  </button>
                ))}
              </div>

              <div className="p-2 border-t border-gray-700 flex items-center justify-between">
                <button
                  className="flex items-center gap-2 px-3 py-1.5 rounded hover:bg-gray-700 text-gray-300 text-sm transition-colors"
                  onClick={() => {
                    window.location.reload();
                  }}
                >
                  <span>🔄</span>
                  <span>Restart</span>
                </button>
                <button
                  className="flex items-center gap-2 px-3 py-1.5 rounded hover:bg-red-900/50 text-red-400 text-sm transition-colors"
                >
                  <span>⏻</span>
                  <span>Shutdown</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="w-px h-6 bg-gray-600 mx-1" />

        {appLaunchers.slice(0, 3).map((app) => (
          <button
            key={app.name}
            className="p-2 rounded hover:bg-gray-700 text-xl transition-colors"
            onClick={() => {
              openWindow({
                appType: app.appType,
                title: app.title,
              });
            }}
            title={app.name}
          >
            {app.icon}
          </button>
        ))}

        <div className="w-px h-6 bg-gray-600 mx-1" />

        <div className="flex items-center gap-1">
          {windows.map((w) => (
            <button
              key={w.id}
              className={`flex items-center gap-2 px-3 py-1.5 rounded text-sm transition-all ${
                !w.isMinimized
                  ? "bg-gray-700 text-white hover:bg-gray-600"
                  : "bg-gray-800 text-gray-400 hover:bg-gray-700"
              }`}
              onClick={() => {
                if (w.isMinimized) {
                  focusWindow(w.id);
                } else {
                  focusWindow(w.id);
                }
              }}
              title={w.title}
            >
              <span>
                {w.appType === "terminal" && "💻"}
                {w.appType === "file-manager" && "📁"}
                {w.appType === "text-editor" && "📝"}
                {w.appType === "system-monitor" && "📊"}
                {w.appType === "settings" && "⚙️"}
              </span>
              <span className="max-w-24 truncate">{w.title}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 px-3">
        <div className="text-center">
          <div className="text-sm font-medium text-gray-200">{formatTime(currentTime)}</div>
          <div className="text-xs text-gray-400">{formatDate(currentTime)}</div>
        </div>
        <div className="w-px h-6 bg-gray-600" />
        <div className="flex items-center gap-1 text-gray-400">
          <span className="text-sm cursor-pointer hover:text-white">🔊</span>
          <span className="text-sm cursor-pointer hover:text-white">📶</span>
          <span className="text-sm cursor-pointer hover:text-white">🔋</span>
        </div>
      </div>
    </div>
  );
}
