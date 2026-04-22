"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useFileSystemStore } from "@/store/fileSystemStore";

interface TextEditorAppProps {
  windowId: string;
  initialFile?: { path: string; name: string };
}

interface HistoryEntry {
  content: string;
  cursorPosition: number;
}

export default function TextEditorApp({ windowId, initialFile }: TextEditorAppProps) {
  const { pathToInode, readFile, createFile, writeFile, getInode } = useFileSystemStore();

  const [content, setContent] = useState("");
  const [currentPath, setCurrentPath] = useState<string | null>(initialFile?.path || null);
  const [currentName, setCurrentName] = useState(initialFile?.name || "Untitled");
  const [isModified, setIsModified] = useState(false);
  const [cursorLine, setCursorLine] = useState(1);
  const [cursorColumn, setCursorColumn] = useState(1);
  const [showFindDialog, setShowFindDialog] = useState(false);
  const [showReplaceDialog, setShowReplaceDialog] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [matchCase, setMatchCase] = useState(false);

  const [history, setHistory] = useState<HistoryEntry[]>([{ content: "", cursorPosition: 0 }]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialFile?.path) {
      loadFile(initialFile.path);
    }
  }, []);

  const loadFile = async (path: string) => {
    try {
      const inode = await pathToInode(path);
      if (inode) {
        const fileContent = await readFile(inode);
        setContent(fileContent);
        setCurrentPath(path);
        setCurrentName(path.split("/").pop() || "Untitled");
        setIsModified(false);
        setHistory([{ content: fileContent, cursorPosition: 0 }]);
        setHistoryIndex(0);
      }
    } catch (error) {
      console.error("Failed to load file:", error);
    }
  };

  const saveFile = async () => {
    if (!currentPath) {
      const name = prompt("Save as:", currentName);
      if (!name) return;

      const defaultPath = `/home/root/${name}`;
      const path = prompt("Full path:", defaultPath);
      if (!path) return;

      const dirPath = path.split("/").slice(0, -1).join("/") || "/";
      const dirInode = await pathToInode(dirPath);
      if (!dirInode) {
        alert(`Directory not found: ${dirPath}`);
        return;
      }

      const fileName = path.split("/").pop() || "untitled.txt";
      const existingInode = await pathToInode(path);

      if (existingInode) {
        await writeFile(existingInode, content);
      } else {
        createFile(dirPath, fileName, "file", { 
          permissions: 0o644, 
          owner: "root", 
          group: "root",
          content 
        });
      }

      setCurrentPath(path);
      setCurrentName(fileName);
      setIsModified(false);
    } else {
      const inode = await pathToInode(currentPath);
      if (inode) {
        await writeFile(inode, content);
        setIsModified(false);
      }
    }
  };

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setContent(newContent);
    setIsModified(true);

    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push({ content: newContent, cursorPosition: e.target.selectionStart });
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);

    updateCursorPosition(e.target);
  };

  const updateCursorPosition = (textarea: HTMLTextAreaElement) => {
    const pos = textarea.selectionStart;
    const text = textarea.value.substring(0, pos);
    const lines = text.split("\n");
    setCursorLine(lines.length);
    setCursorColumn(lines[lines.length - 1].length + 1);
  };

  const handleCursorMove = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    updateCursorPosition(e.currentTarget);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      const entry = history[newIndex];
      setContent(entry.content);
      setIsModified(true);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      const entry = history[newIndex];
      setContent(entry.content);
      setIsModified(true);
    }
  };

  const handleFind = () => {
    setShowFindDialog(true);
    setShowReplaceDialog(false);
  };

  const handleReplace = () => {
    setShowReplaceDialog(true);
    setShowFindDialog(true);
  };

  const performFind = useCallback(() => {
    if (!findText) return;
    const flags = matchCase ? "g" : "gi";
    const regex = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
    const matches: { start: number; end: number }[] = [];
    let match;

    while ((match = regex.exec(content)) !== null) {
      matches.push({ start: match.index, end: match.index + match[0].length });
    }

    if (matches.length > 0 && textareaRef.current) {
      textareaRef.current.setSelectionRange(matches[0].start, matches[0].end);
      textareaRef.current.focus();
    }

    return matches;
  }, [findText, matchCase, content]);

  const performReplace = useCallback(() => {
    if (!findText) return;
    const flags = matchCase ? "g" : "gi";
    const regex = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
    const newContent = content.replace(regex, replaceText);
    setContent(newContent);
    setIsModified(true);
    setShowFindDialog(false);
    setShowReplaceDialog(false);
  }, [findText, replaceText, matchCase, content]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) {
      switch (e.key.toLowerCase()) {
        case "s":
          e.preventDefault();
          saveFile();
          break;
        case "z":
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          break;
        case "f":
          e.preventDefault();
          handleFind();
          break;
        case "h":
          e.preventDefault();
          handleReplace();
          break;
      }
    }
  };

  const lineCount = content.split("\n").length;

  const getLineNumbers = () => {
    const lines = content.split("\n");
    return lines.map((_, index) => index + 1);
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 text-gray-200" onKeyDown={handleKeyDown}>
      <div className="flex items-center gap-1 px-2 py-1 bg-gray-800 border-b border-gray-700 text-sm">
        <button
          className="px-2 py-0.5 rounded hover:bg-gray-700 transition-colors"
          onClick={saveFile}
        >
          File
        </button>
        <button
          className="px-2 py-0.5 rounded hover:bg-gray-700 transition-colors"
          onClick={handleUndo}
        >
          Edit
        </button>
        <button
          className="px-2 py-0.5 rounded hover:bg-gray-700 transition-colors"
          onClick={handleFind}
        >
          View
        </button>
        <div className="flex-1" />
        <span className={`text-xs ${isModified ? "text-yellow-400" : "text-gray-500"}`}>
          {isModified && "• "}
          {currentName}
        </span>
      </div>

      {showFindDialog && (
        <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-400">Find:</label>
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              className="w-40 px-2 py-1 bg-gray-900 border border-gray-600 rounded text-sm focus:outline-none focus:border-blue-500"
              placeholder="Search..."
              autoFocus
            />
          </div>

          {showReplaceDialog && (
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-400">Replace:</label>
              <input
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                className="w-40 px-2 py-1 bg-gray-900 border border-gray-600 rounded text-sm focus:outline-none focus:border-blue-500"
                placeholder="Replace with..."
              />
            </div>
          )}

          <label className="flex items-center gap-1 text-xs text-gray-400">
            <input
              type="checkbox"
              checked={matchCase}
              onChange={(e) => setMatchCase(e.target.checked)}
              className="rounded"
            />
            Match Case
          </label>

          <button
            className="px-3 py-1 bg-blue-600 hover:bg-blue-500 rounded text-sm transition-colors"
            onClick={performFind}
          >
            Find
          </button>

          {showReplaceDialog && (
            <button
              className="px-3 py-1 bg-blue-600 hover:bg-blue-500 rounded text-sm transition-colors"
              onClick={performReplace}
            >
              Replace All
            </button>
          )}

          <button
            className="px-2 py-1 hover:bg-gray-700 rounded text-gray-400 text-sm transition-colors"
            onClick={() => {
              setShowFindDialog(false);
              setShowReplaceDialog(false);
            }}
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden" ref={editorRef}>
        <div className="bg-gray-800 border-r border-gray-700 py-2 px-3 text-right text-xs text-gray-500 select-none overflow-hidden">
          {getLineNumbers().map((num) => (
            <div key={num} className={`leading-6 ${cursorLine === num ? "text-gray-300" : ""}`}>
              {num}
            </div>
          ))}
        </div>

        <div className="flex-1 relative overflow-auto">
          <textarea
            ref={textareaRef}
            value={content}
            onChange={handleContentChange}
            onKeyUp={handleCursorMove}
            onClick={handleCursorMove}
            onSelect={handleCursorMove}
            className="w-full h-full p-2 bg-transparent text-gray-200 resize-none outline-none font-mono text-sm leading-6"
            placeholder="Start typing..."
            spellCheck={false}
            tabIndex={0}
          />
        </div>
      </div>

      <div className="flex items-center justify-between px-3 py-1 bg-gray-800 border-t border-gray-700 text-xs text-gray-400">
        <div className="flex items-center gap-4">
          <span>
            Ln {cursorLine}, Col {cursorColumn}
          </span>
          <span>{lineCount} lines</span>
          <span>{content.length} characters</span>
        </div>
        <div className="flex items-center gap-4">
          <span>UTF-8</span>
          <span>Plain Text</span>
        </div>
      </div>
    </div>
  );
}
