"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useWindowStore } from "@/store/windowStore";
import type { WindowState } from "@/lib/types";
import { TASKBAR_HEIGHT } from "@/lib/constants";
import dynamic from "next/dynamic";

const TerminalApp = dynamic(() => import("../apps/TerminalApp"), { ssr: false });
const FileManagerApp = dynamic(() => import("../apps/FileManagerApp"), { ssr: false });
const TextEditorApp = dynamic(() => import("../apps/TextEditorApp"), { ssr: false });
const SystemMonitorApp = dynamic(() => import("../apps/SystemMonitorApp"), { ssr: false });
const SettingsApp = dynamic(() => import("../apps/SettingsApp"), { ssr: false });

interface WindowProps {
  window: WindowState;
}

const RESIZE_HANDLE_SIZE = 8;

export function Window({ window }: WindowProps) {
  const {
    focusWindow,
    closeWindow,
    minimizeWindow,
    maximizeWindow,
    setDragging,
    setResizing,
    handleDragMove,
    handleResizeMove,
    endDragOrResize,
    snapRegion,
    draggingWindow,
    resizingWindow,
    getWindow,
  } = useWindowStore();

  const windowRef = useRef<HTMLDivElement>(null);
  const [isDraggingThis, setIsDraggingThis] = useState(false);
  const [isResizingThis, setIsResizingThis] = useState(false);

  const handleTitleMouseDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      focusWindow(window.id);
      setDragging(window.id, e.clientX, e.clientY, window.x, window.y);
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [window.id, window.x, window.y, focusWindow, setDragging]
  );

  const handleResizeMouseDown = useCallback(
    (e: React.PointerEvent, edge: string) => {
      e.preventDefault();
      e.stopPropagation();
      focusWindow(window.id);
      setResizing(
        window.id,
        edge,
        e.clientX,
        e.clientY,
        window.x,
        window.y,
        window.width,
        window.height
      );
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [window.id, window.x, window.y, window.width, window.height, focusWindow, setResizing]
  );

  const handleGlobalPointerMove = useCallback(
    (e: PointerEvent) => {
      if (draggingWindow === window.id) {
        setIsDraggingThis(true);
        const screenWidth = globalThis.window.innerWidth;
        const screenHeight = globalThis.window.innerHeight - TASKBAR_HEIGHT;
        handleDragMove(e.clientX, e.clientY, screenWidth, screenHeight);
      } else if (resizingWindow === window.id) {
        setIsResizingThis(true);
        handleResizeMove(e.clientX, e.clientY);
      } else {
        setIsDraggingThis(false);
        setIsResizingThis(false);
      }
    },
    [draggingWindow, resizingWindow, window.id, handleDragMove, handleResizeMove]
  );

  const handleGlobalPointerUp = useCallback(() => {
    if (draggingWindow === window.id || resizingWindow === window.id) {
      endDragOrResize();
      setIsDraggingThis(false);
      setIsResizingThis(false);
    }
  }, [draggingWindow, resizingWindow, window.id, endDragOrResize]);

  useEffect(() => {
    document.addEventListener("pointermove", handleGlobalPointerMove);
    document.addEventListener("pointerup", handleGlobalPointerUp);
    return () => {
      document.removeEventListener("pointermove", handleGlobalPointerMove);
      document.removeEventListener("pointerup", handleGlobalPointerUp);
    };
  }, [handleGlobalPointerMove, handleGlobalPointerUp]);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    focusWindow(window.id);
  };

  const currentWindow = getWindow(window.id);
  if (!currentWindow) return null;

  const getSnapPreview = () => {
    if (snapRegion && draggingWindow === window.id) {
      const screenWidth = globalThis.window.innerWidth;
      const screenHeight = globalThis.window.innerHeight - TASKBAR_HEIGHT;

      switch (snapRegion) {
        case "left":
          return {
            left: 0,
            top: 0,
            width: Math.floor(screenWidth / 2),
            height: screenHeight,
          };
        case "right":
          return {
            left: Math.floor(screenWidth / 2),
            top: 0,
            width: Math.floor(screenWidth / 2),
            height: screenHeight,
          };
        case "top":
          return {
            left: 0,
            top: 0,
            width: screenWidth,
            height: screenHeight,
          };
      }
    }
    return null;
  };

  const snapPreview = getSnapPreview();

  const renderAppContent = () => {
    const initialFile = window.state?.initialFile as { path: string; name: string } | undefined;

    switch (window.appType) {
      case "terminal":
        return <TerminalApp windowId={window.id} />;
      case "file-manager":
        return <FileManagerApp windowId={window.id} />;
      case "text-editor":
        return <TextEditorApp windowId={window.id} initialFile={initialFile} />;
      case "system-monitor":
        return <SystemMonitorApp windowId={window.id} />;
      case "settings":
        return <SettingsApp windowId={window.id} />;
      default:
        return (
          <div className="flex items-center justify-center h-full text-gray-400">
            Unknown app type: {window.appType}
          </div>
        );
    }
  };

  return (
    <>
      {snapPreview && (
        <div
          className="fixed pointer-events-none border-2 border-blue-400 bg-blue-400/20 rounded z-50"
          style={{
            left: snapPreview.left,
            top: snapPreview.top,
            width: snapPreview.width,
            height: snapPreview.height,
          }}
        />
      )}

      <div
        ref={windowRef}
        className="fixed flex flex-col bg-gray-800 border border-gray-600 rounded-lg overflow-hidden shadow-2xl"
        style={{
          left: currentWindow.x,
          top: currentWindow.y,
          width: currentWindow.width,
          height: currentWindow.height,
          zIndex: currentWindow.zIndex,
        }}
        onMouseDown={handleMouseDown}
      >
        <div
          className="flex items-center justify-between px-3 py-2 bg-gray-700 cursor-move select-none border-b border-gray-600"
          onPointerDown={handleTitleMouseDown}
        >
          <div className="flex items-center gap-2 text-sm text-gray-200 font-medium truncate">
            <div className="w-3 h-3 bg-gray-400 rounded-sm" />
            <span className="truncate">{currentWindow.title}</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-500 rounded transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                minimizeWindow(window.id);
              }}
              title="Minimize"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
              </svg>
            </button>

            <button
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-white hover:bg-gray-500 rounded transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                maximizeWindow(window.id);
              }}
              title="Maximize"
            >
              {currentWindow.isMaximized ? (
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3"
                  />
                </svg>
              ) : (
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="4" y="4" width="16" height="16" rx="2" strokeWidth={2} />
                </svg>
              )}
            </button>

            <button
              className="w-6 h-6 flex items-center justify-center text-gray-400 hover:text-white hover:bg-red-500 rounded transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                closeWindow(window.id);
              }}
              title="Close"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden bg-gray-900">
          {(isDraggingThis || isResizingThis) ? (
            <div className="w-full h-full bg-gray-800/80 backdrop-blur-sm" />
          ) : (
            renderAppContent()
          )}
        </div>

        <div
          className="absolute top-8 left-0 right-0 h-1 cursor-n-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "n")}
        />
        <div
          className="absolute bottom-0 left-0 right-0 h-1 cursor-s-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "s")}
        />
        <div
          className="absolute top-8 bottom-0 left-0 w-1 cursor-w-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "w")}
        />
        <div
          className="absolute top-8 bottom-0 right-0 w-1 cursor-e-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "e")}
        />

        <div
          className="absolute top-8 left-0 w-4 h-4 cursor-nw-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "nw")}
        />
        <div
          className="absolute top-8 right-0 w-4 h-4 cursor-ne-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "ne")}
        />
        <div
          className="absolute bottom-0 left-0 w-4 h-4 cursor-sw-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "sw")}
        />
        <div
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize"
          onPointerDown={(e) => handleResizeMouseDown(e, "se")}
        />
      </div>
    </>
  );
}
