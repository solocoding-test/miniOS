"use client";

import { useWindowStore } from "@/store/windowStore";
import { useFileSystemStore } from "@/store/fileSystemStore";

interface ContextMenuProps {
  position: { x: number; y: number } | null;
  onClose: () => void;
}

export function ContextMenu({ position, onClose }: ContextMenuProps) {
  const { openWindow } = useWindowStore();
  const { createFile, createDirectory } = useFileSystemStore();

  if (!position) return null;

  const handleNewTerminal = () => {
    openWindow({
      appType: "terminal",
      title: "Terminal",
    });
    onClose();
  };

  const handleNewFile = async () => {
    createFile("/home/root", "new-file.txt", "file", { permissions: 0o644, owner: "root", group: "root" });
    onClose();
  };

  const handleNewFolder = async () => {
    createDirectory("/home/root", "new-folder", { permissions: 0o755, owner: "root", group: "root" });
    onClose();
  };

  const handleNewTextEditor = () => {
    openWindow({
      appType: "text-editor",
      title: "Text Editor",
    });
    onClose();
  };

  const handleNewFileManager = () => {
    openWindow({
      appType: "file-manager",
      title: "Files",
    });
    onClose();
  };

  const handleRefresh = () => {
    onClose();
  };

  const menuItems = [
    {
      label: "Open Terminal",
      icon: "💻",
      onClick: handleNewTerminal,
    },
    {
      label: "Open Files",
      icon: "📁",
      onClick: handleNewFileManager,
    },
    {
      label: "New Text Document",
      icon: "📄",
      onClick: handleNewFile,
    },
    {
      label: "New Folder",
      icon: "📂",
      onClick: handleNewFolder,
    },
    {
      separator: true,
    },
    {
      label: "Refresh",
      icon: "🔄",
      onClick: handleRefresh,
    },
  ];

  return (
    <div
      className="fixed z-50 w-56 bg-gray-800 border border-gray-600 rounded-lg shadow-2xl overflow-hidden py-1"
      style={{
        left: Math.min(position.x, globalThis.window.innerWidth - 230),
        top: Math.min(position.y, globalThis.window.innerHeight - 300),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {menuItems.map((item, index) =>
        "separator" in item ? (
          <div key={index} className="my-1 border-t border-gray-700" />
        ) : (
          <button
            key={index}
            className="w-full flex items-center gap-3 px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 transition-colors text-left"
            onClick={item.onClick}
          >
            <span className="w-4 text-center">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        )
      )}
    </div>
  );
}
