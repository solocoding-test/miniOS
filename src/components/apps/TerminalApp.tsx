"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useProcessStore } from "@/store/processStore";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { useSettingsStore } from "@/store/settingsStore";
import { DEFAULT_ENV } from "@/lib/constants";
import { lex } from "@/lib/shell/parser";
import { parse } from "@/lib/shell/parser";
import { executeAST, COMMAND_REGISTRY, executeSimpleCommand } from "@/lib/shell/executor";
import type { Process, ProcessState } from "@/lib/types";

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

  const { createProcess, getProcess, updateProcess, setProcessState } = useProcessStore();
  const { readFile, pathToInode, inodeToPath, readDirectory, getInode } = useFileSystemStore();
  const { settings } = useSettingsStore();

  const inputRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [processId, setProcessId] = useState<number | null>(null);

  useEffect(() => {
    const welcomeOutput: TerminalHistoryEntry[] = [
      { type: "output", content: "" },
      { type: "output", content: "Welcome to MiniOS Terminal!" },
      { type: "output", content: "Type 'help' to see available commands." },
      { type: "output", content: "" },
    ];
    setHistory(welcomeOutput);

    const pid = createProcess({
      name: "bash",
      priority: 10,
      parentPid: 1,
      env: { ...DEFAULT_ENV },
    });
    setProcessId(pid);
    setProcessState(pid, "running");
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
    const isExecuting = false;

    if (e.key === "Enter" && !isExecuting) {
      e.preventDefault();
      if (currentInput.trim()) {
        setHistory((prev) => [
          ...prev,
          { type: "prompt", content: getPrompt() + currentInput },
        ]);
        setCommandHistory((prev) => [...prev, currentInput]);
        setHistoryIndex(-1);

        await executeCommand(currentInput);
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
      if (cursorPos > 0) {
        setCursorPos((prev) => prev - 1);
      }
    } else if (e.key === "ArrowRight") {
      if (cursorPos < currentInput.length) {
        setCursorPos((prev) => prev + 1);
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      await handleTabCompletion();
    } else if (e.key === "Backspace") {
      if (cursorPos > 0) {
        setCurrentInput((prev) => prev.slice(0, cursorPos - 1) + prev.slice(cursorPos));
        setCursorPos((prev) => prev - 1);
      }
    } else if (e.key === "Delete") {
      if (cursorPos < currentInput.length) {
        setCurrentInput((prev) => prev.slice(0, cursorPos) + prev.slice(cursorPos + 1));
      }
    } else if (e.key === "Home") {
      setCursorPos(0);
    } else if (e.key === "End") {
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

    let completions: string[] = [];

    if (parts.length === 1 || parts[parts.length - 2]?.match(/^(cd|ls|cat|rm|mkdir|rmdir)$/)) {
      completions = await getPathCompletions(lastPart);
    }

    if (parts.length === 1) {
      const commandCompletions = Object.keys(COMMAND_REGISTRY).filter((cmd) =>
        cmd.startsWith(lastPart)
      );
      completions = [...new Set([...completions, ...commandCompletions])];
    }

    if (completions.length === 1) {
      const commonPrefix = getCommonPrefix(completions);
      const newInput = currentInput.slice(0, currentInput.length - lastPart.length) + commonPrefix;
      setCurrentInput(newInput);
      setCursorPos(newInput.length);

      if (commonPrefix === completions[0] && !commonPrefix.endsWith("/")) {
        setHistory((prev) => [
          ...prev,
          { type: "output", content: getPrompt() + currentInput },
        ]);
      }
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

      const inode = await pathToInode(searchPath);
      if (!inode) return [];

      const dirInode = await getInode(inode);
      if (!dirInode || dirInode.type !== "directory") return [];

      const entries = await readDirectory(inode);
      return entries
        .filter((e) => e.name.startsWith(prefix))
        .map((e) => {
          const baseName = partial.includes("/")
            ? partial.slice(0, partial.lastIndexOf("/") + 1) + e.name
            : e.name;
          return e.type === "directory" ? baseName + "/" : baseName;
        });
    } catch {
      return [];
    }
  };

  const executeCommand = async (input: string) => {
    const trimmed = input.trim();
    if (!trimmed) return;

    try {
      const tokens = lex(trimmed);
      const ast = parse(tokens);

      const result = await executeAST(ast, {
        cwd,
        env: { ...env },
        stdin: [],
        stdout: [],
        stderr: [],
      });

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

      if (result.newCwd && result.newCwd !== cwd) {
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
