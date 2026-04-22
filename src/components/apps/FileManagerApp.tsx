"use client";

import { useState, useEffect, useCallback } from "react";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { useWindowStore } from "@/store/windowStore";

interface FileManagerAppProps {
  windowId: string;
}

interface DirectoryEntry {
  name: string;
  type: "file" | "directory" | "symlink";
  inode: number;
  permissions: number;
  owner: string;
  group: string;
  size: number;
  mtime: number;
}

type ViewMode = "icon" | "list";

export default function FileManagerApp({ windowId }: FileManagerAppProps) {
  const {
    inodeToPath,
    createFile,
    createDirectory,
    deleteFile,
  } = useFileSystemStore();

  const { openWindow } = useWindowStore();

  const [currentPath, setCurrentPath] = useState("/home/root");
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("icon");
  const [history, setHistory] = useState<string[]>(["/home/root"]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const loadDirectory = useCallback(async (path: string) => {
    setIsLoading(true);
    try {
      const listDir = useFileSystemStore.getState().listDirectory;
      const rawEntries = listDir(path);
      if (!rawEntries) {
        setEntries([]);
        return;
      }

      const convertedEntries: DirectoryEntry[] = rawEntries.map((e) => ({
        name: e.name,
        type: e.inode.type,
        inode: e.inode.ino,
        permissions: e.inode.permissions,
        owner: e.inode.owner,
        group: e.inode.group,
        size: e.inode.size,
        mtime: e.inode.mtime,
      }));

      const sortedEntries = convertedEntries.sort((a, b) => {
        if (a.type === b.type) {
          return a.name.localeCompare(b.name);
        }
        return a.type === "directory" ? -1 : 1;
      });

      setEntries(sortedEntries);
    } catch (error) {
      console.error("Failed to load directory:", error);
      setEntries([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, loadDirectory]);

  const navigateTo = useCallback(
    (path: string) => {
      const newHistory = history.slice(0, historyIndex + 1);
      newHistory.push(path);
      setHistory(newHistory);
      setHistoryIndex(newHistory.length - 1);
      setCurrentPath(path);
      setSelectedEntry(null);
    },
    [history, historyIndex]
  );

  const goBack = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setCurrentPath(history[newIndex]);
      setSelectedEntry(null);
    }
  };

  const goForward = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setCurrentPath(history[newIndex]);
      setSelectedEntry(null);
    }
  };

  const goUp = () => {
    if (currentPath !== "/") {
      const parentPath = currentPath.split("/").slice(0, -1).join("/") || "/";
      navigateTo(parentPath);
    }
  };

  const handleEntryClick = (entry: DirectoryEntry) => {
    setSelectedEntry(entry.name);
  };

  const handleEntryDoubleClick = async (entry: DirectoryEntry) => {
    if (entry.type === "directory") {
      const newPath = currentPath === "/" ? `/${entry.name}` : `${currentPath}/${entry.name}`;
      navigateTo(newPath);
    } else if (entry.type === "file") {
      openWindow({
        appType: "text-editor",
        title: entry.name,
        initialFile: {
          path: currentPath === "/" ? `/${entry.name}` : `${currentPath}/${entry.name}`,
          name: entry.name,
        },
      });
    }
  };

  const handleNewFolder = () => {
    const name = prompt("Folder name:", "New Folder");
    if (name) {
      createDirectory(currentPath, name, { 
        permissions: 0o755, 
        owner: "root", 
        group: "root" 
      });
      loadDirectory(currentPath);
    }
  };

  const handleNewFile = () => {
    const name = prompt("File name:", "New File.txt");
    if (name) {
      createFile(currentPath, name, "file", { 
        permissions: 0o644, 
        owner: "root", 
        group: "root",
        content: "" 
      });
      loadDirectory(currentPath);
    }
  };

  const handleDelete = () => {
    if (!selectedEntry) return;
    if (confirm(`Delete ${selectedEntry}?`)) {
      const fullPath = currentPath === "/" 
        ? `/${selectedEntry}` 
        : `${currentPath}/${selectedEntry}`;
      deleteFile(fullPath);
      setSelectedEntry(null);
      loadDirectory(currentPath);
    }
  };

  const formatSize = (size: number): string => {
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  };

  const formatDate = (timestamp: number): string => {
    return new Date(timestamp * 1000).toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getEntryIcon = (entry: DirectoryEntry): string => {
    if (entry.type === "directory") return "📁";
    if (entry.type === "symlink") return "🔗";
    const ext = entry.name.split(".").pop()?.toLowerCase();
    if (ext === "txt" || ext === "md") return "📄";
    if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "gif") return "🖼️";
    if (ext === "json") return "📋";
    if (ext === "html" || ext === "css" || ext === "js" || ext === "ts") return "💻";
    return "📄";
  };

  const getPathParts = () => {
    if (currentPath === "/") return [{ name: "Root", path: "/" }];
    const parts = currentPath.split("/").filter(Boolean);
    const result = [{ name: "Root", path: "/" }];
    let current = "";
    for (const part of parts) {
      current += "/" + part;
      result.push({ name: part, path: current });
    }
    return result;
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 text-gray-200">
      <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
        <button
          className={`p-1.5 rounded ${
            historyIndex > 0
              ? "hover:bg-gray-700 text-gray-300"
              : "text-gray-600 cursor-not-allowed"
          }`}
          onClick={goBack}
          disabled={historyIndex <= 0}
          title="Back"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <button
          className={`p-1.5 rounded ${
            historyIndex < history.length - 1
              ? "hover:bg-gray-700 text-gray-300"
              : "text-gray-600 cursor-not-allowed"
          }`}
          onClick={goForward}
          disabled={historyIndex >= history.length - 1}
          title="Forward"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        <button
          className="p-1.5 rounded hover:bg-gray-700 text-gray-300"
          onClick={goUp}
          title="Up"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
          </svg>
        </button>

        <div className="flex-1 flex items-center gap-1 px-3 py-1.5 bg-gray-900 rounded border border-gray-700 overflow-x-auto">
          {getPathParts().map((part, index) => (
            <button
              key={part.path}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-gray-700 text-sm whitespace-nowrap ${
                part.path === currentPath ? "text-blue-400" : "text-gray-300"
              }`}
              onClick={() => navigateTo(part.path)}
            >
              {index === 0 ? "🏠" : undefined}
              {part.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 border-l border-gray-700 pl-2">
          <button
            className={`p-1.5 rounded ${
              viewMode === "icon" ? "bg-gray-700 text-blue-400" : "hover:bg-gray-700 text-gray-300"
            }`}
            onClick={() => setViewMode("icon")}
            title="Icon View"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          </button>
          <button
            className={`p-1.5 rounded ${
              viewMode === "list" ? "bg-gray-700 text-blue-400" : "hover:bg-gray-700 text-gray-300"
            }`}
            onClick={() => setViewMode("list")}
            title="List View"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <rect x="3" y="3" width="18" height="3" rx="1" />
              <rect x="3" y="9" width="18" height="3" rx="1" />
              <rect x="3" y="15" width="18" height="3" rx="1" />
            </svg>
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-48 bg-gray-800 border-r border-gray-700 overflow-y-auto p-2 hidden md:block">
          <div className="text-xs text-gray-500 uppercase tracking-wider mb-2 px-2">Places</div>
          {[
            { name: "Home", path: "/home/root", icon: "🏠" },
            { name: "Desktop", path: "/home/root/Desktop", icon: "🖥️" },
            { name: "Documents", path: "/home/root/Documents", icon: "📄" },
            { name: "Root", path: "/", icon: "📂" },
          ].map((item) => (
            <button
              key={item.path}
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-sm transition-colors ${
                currentPath === item.path || currentPath.startsWith(item.path + "/")
                  ? "bg-gray-700 text-blue-400"
                  : "text-gray-300 hover:bg-gray-700/50"
              }`}
              onClick={() => navigateTo(item.path)}
            >
              <span>{item.icon}</span>
              <span>{item.name}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-auto p-4">
          {isLoading ? (
            <div className="flex items-center justify-center h-full text-gray-500">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-gray-600 border-t-blue-400 rounded-full animate-spin" />
                <span>Loading...</span>
              </div>
            </div>
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-500">
              <span className="text-4xl mb-2">📭</span>
              <span>This folder is empty</span>
            </div>
          ) : viewMode === "icon" ? (
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
              {entries.map((entry) => (
                <button
                  key={entry.name}
                  className={`flex flex-col items-center gap-1 p-2 rounded transition-colors ${
                    selectedEntry === entry.name
                      ? "bg-blue-600/30 ring-1 ring-blue-500"
                      : "hover:bg-gray-800"
                  }`}
                  onClick={() => handleEntryClick(entry)}
                  onDoubleClick={() => handleEntryDoubleClick(entry)}
                >
                  <span className="text-3xl">{getEntryIcon(entry)}</span>
                  <span className="text-xs text-center break-all line-clamp-2 max-w-full">
                    {entry.name}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gray-800">
                <tr className="text-left text-gray-400 border-b border-gray-700">
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Size</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Modified</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.name}
                    className={`border-b border-gray-800 transition-colors ${
                      selectedEntry === entry.name
                        ? "bg-blue-600/20"
                        : "hover:bg-gray-800/50"
                    }`}
                    onClick={() => handleEntryClick(entry)}
                    onDoubleClick={() => handleEntryDoubleClick(entry)}
                  >
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <span>{getEntryIcon(entry)}</span>
                        <span>{entry.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-gray-400">
                      {entry.type === "directory" ? "-" : formatSize(entry.size)}
                    </td>
                    <td className="px-3 py-1.5 text-gray-400">
                      {entry.type === "directory"
                        ? "Folder"
                        : entry.type === "symlink"
                        ? "Symbolic Link"
                        : "File"}
                    </td>
                    <td className="px-3 py-1.5 text-gray-400">{formatDate(entry.mtime)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-800 border-t border-gray-700 text-xs text-gray-400">
        <span>
          {entries.length} items
          {selectedEntry && ` | ${selectedEntry} selected`}
        </span>
        <span>{currentPath}</span>
      </div>
    </div>
  );
}
