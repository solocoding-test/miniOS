"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { useSettingsStore } from "@/store/settingsStore";
import { DEFAULT_ENV } from "@/lib/constants";
import { executeCommand } from "@/lib/shell/simpleShell";
import type { ShellContext } from "@/lib/shell/simpleShell";

interface TerminalAppProps {
  windowId: string;
}

interface TerminalHistoryEntry {
  type: "input" | "output" | "error" | "prompt";
  content: string;
}

export default function TerminalApp({ windowId }: TerminalAppProps) {
  const [history, setHistory] = useState<TerminalHistoryEntry[]>([]);
  const [currentInput, setCurrentInput] = useState("");
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [cwd, setCwd] = useState("/home/root");
  const [env, setEnv] = useState<Record<string, string>>({ ...DEFAULT_ENV });
  const [cursorPos, setCursorPos] = useState(0);

  const { pathToInode, readDirectory, getInode } = useFileSystemStore();
  const { settings } = useSettingsStore();

  const inputRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const welcomeOutput: TerminalHistoryEntry[] = [
      { type: "output", content: "" },
      { type: "output", content: "Welcome to MiniOS Terminal!" },
      { type: "output", content: "Type 'help' to see available commands." },
      { type: "output", content: "" },
    ];
    setHistory(welcomeOutput);
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [history, currentInput]);

  const getPrompt = useCallback(() => {
    return `root@minios:${cwd === "/home/root" ? "~" : cwd}$ `;
  }, [cwd]);

  const handleKeyDown = async (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (currentInput.trim()) {
        setHistory((prev) => [
          ...prev,
          { type: "prompt", content: getPrompt() + currentInput },
        ]);
        setCommandHistory((prev) => [...prev, currentInput]);
        setHistoryIndex(-1);

        await runCommand(currentInput);
      } else {
        setHistory((prev) => [
          ...prev,
          { type: "prompt", content: getPrompt() },
        ]);
      }
      setCurrentInput("");
      setCursorPos(0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (commandHistory.length > 0) {
        const newIndex = historyIndex < commandHistory.length - 1 ? historyIndex + 1 : historyIndex;
        setHistoryIndex(newIndex);
        if (newIndex >= 0) {
          const cmd = commandHistory[commandHistory.length - 1 - newIndex];
          setCurrentInput(cmd);
          setCursorPos(cmd.length);
        }
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex > 0) {
        const newIndex = historyIndex - 1;
        setHistoryIndex(newIndex);
        const cmd = commandHistory[commandHistory.length - 1 - newIndex];
        setCurrentInput(cmd);
        setCursorPos(cmd.length);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setCurrentInput("");
        setCursorPos(0);
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (cursorPos > 0) {
        setCursorPos((prev) => prev - 1);
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (cursorPos < currentInput.length) {
        setCursorPos((prev) => prev + 1);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      await handleTabCompletion();
    } else if (e.key === "Backspace") {
      e.preventDefault();
      if (cursorPos > 0) {
        setCurrentInput((prev) => prev.slice(0, cursorPos - 1) + prev.slice(cursorPos));
        setCursorPos((prev) => prev - 1);
      }
    } else if (e.key === "Delete") {
      e.preventDefault();
      if (cursorPos < currentInput.length) {
        setCurrentInput((prev) => prev.slice(0, cursorPos) + prev.slice(cursorPos + 1));
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      setCursorPos(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setCursorPos(currentInput.length);
    } else if (e.ctrlKey && e.key === "c") {
      e.preventDefault();
      setHistory((prev) => [
        ...prev,
        { type: "prompt", content: getPrompt() + currentInput + "^C" },
      ]);
      setCurrentInput("");
      setCursorPos(0);
    } else if (e.ctrlKey && e.key === "l") {
      e.preventDefault();
      setHistory([]);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      setCurrentInput((prev) => prev.slice(0, cursorPos) + e.key + prev.slice(cursorPos));
      setCursorPos((prev) => prev + 1);
    }
  };

  const handleTabCompletion = async () => {
    const parts = currentInput.split(/\s+/);
    const lastPart = parts[parts.length - 1] || "";

    if (!lastPart) return;

    const completions = await getPathCompletions(lastPart);

    if (completions.length === 1) {
      const commonPrefix = getCommonPrefix(completions);
      const newInput = currentInput.slice(0, currentInput.length - lastPart.length) + commonPrefix;
      setCurrentInput(newInput);
      setCursorPos(newInput.length);
    } else if (completions.length > 1) {
      setHistory((prev) => [
        ...prev,
        { type: "prompt", content: getPrompt() + currentInput },
        { type: "output", content: completions.join("  ") },
      ]);
    }
  };

  const getCommonPrefix = (strings: string[]): string => {
    if (strings.length === 0) return "";
    const sorted = [...strings].sort();
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    let i = 0;
    while (i < first.length && i < last.length && first[i] === last[i]) {
      i++;
    }
    return first.slice(0, i);
  };

  const getPathCompletions = async (partial: string): Promise<string[]> => {
    try {
      let searchPath = partial;
      let prefix = "";

      if (partial.includes("/")) {
        const lastSlashIndex = partial.lastIndexOf("/");
        searchPath = partial.slice(0, lastSlashIndex) || "/";
        prefix = partial.slice(lastSlashIndex + 1);
      } else {
        searchPath = cwd;
        prefix = partial;
      }

      const listDir = useFileSystemStore.getState().listDirectory;
      const entries = listDir(searchPath);
      if (!entries) return [];

      return entries
        .filter((e) => e.name.startsWith(prefix))
        .map((e) => {
          const baseName = partial.includes("/")
            ? partial.slice(0, partial.lastIndexOf("/") + 1) + e.name
            : e.name;
          return e.inode.type === "directory" ? baseName + "/" : baseName;
        });
    } catch {
      return [];
    }
  };

  const runCommand = async (input: string) => {
    const trimmed = input.trim();
    if (!trimmed) return;

    try {
      const context: ShellContext = {
        cwd,
        env: { ...env },
      };

      if (trimmed === "clear") {
        setHistory([]);
        return;
      }

      const result = await executeCommand(trimmed, context);

      if (result.stdout.length > 0) {
        const output = result.stdout.join("\n");
        setHistory((prev) => [
          ...prev,
          { type: "output", content: output },
        ]);
      }

      if (result.stderr.length > 0) {
        const error = result.stderr.join("\n");
        setHistory((prev) => [
          ...prev,
          { type: "error", content: error },
        ]);
      }

      if (result.newCwd) {
        setCwd(result.newCwd);
      }

      if (result.newEnv) {
        setEnv(result.newEnv);
      }
    } catch (error: any) {
      setHistory((prev) => [
        ...prev,
        { type: "error", content: `bash: ${error?.message || "command failed"}` },
      ]);
    }
  };

  const renderLine = (entry: TerminalHistoryEntry) => {
    switch (entry.type) {
      case "prompt":
        return (
          <div key={Math.random()} className="whitespace-pre">
            <span className="text-green-400">{entry.content}</span>
          </div>
        );
      case "output":
        return (
          <div key={Math.random()} className="whitespace-pre text-gray-200">
            {entry.content}
          </div>
        );
      case "error":
        return (
          <div key={Math.random()} className="whitespace-pre text-red-400">
            {entry.content}
          </div>
        );
      default:
        return null;
    }
  };

  const renderCurrentLine = () => {
    const beforeCursor = currentInput.slice(0, cursorPos);
    const afterCursor = currentInput.slice(cursorPos);

    return (
      <div className="whitespace-pre flex">
        <span className="text-green-400">{getPrompt()}</span>
        <span className="text-gray-200">{beforeCursor}</span>
        <span className="inline-block w-2 h-5 bg-gray-400 animate-pulse align-middle" />
        <span className="text-gray-200">{afterCursor}</span>
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-full bg-gray-900 p-2 overflow-y-auto font-mono cursor-text"
      style={{ fontSize: settings.terminal.fontSize || 14 }}
      onKeyDown={handleKeyDown}
      onKeyPress={handleKeyPress}
      tabIndex={0}
      onClick={() => inputRef.current?.focus()}
    >
      <div ref={inputRef} tabIndex={-1} className="outline-none">
        {history.map(renderLine)}
        {renderCurrentLine()}
      </div>
    </div>
  );
}
