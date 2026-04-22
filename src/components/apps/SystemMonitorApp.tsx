"use client";

import { useState, useEffect, useCallback } from "react";
import { useProcessStore } from "@/store/processStore";
import { useFileSystemStore } from "@/store/fileSystemStore";

interface SystemMonitorAppProps {
  windowId: string;
}

type SortField = "pid" | "name" | "state" | "cpu" | "memory";
type SortDirection = "asc" | "desc";

export default function SystemMonitorApp({ windowId }: SystemMonitorAppProps) {
  const { processes, getProcess, killProcess } = useProcessStore();
  const { superblock, inodeTable } = useFileSystemStore();

  const [sortField, setSortField] = useState<SortField>("pid");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [searchText, setSearchText] = useState("");
  const [selectedPid, setSelectedPid] = useState<number | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memoryHistory, setMemoryHistory] = useState<number[]>([]);

  const MAX_HISTORY = 60;
  const processesArray = Array.from(processes.values());

  useEffect(() => {
    const interval = setInterval(() => {
      const runningProcesses = processesArray.filter((p) => p.state === "running").length;
      const cpuUsage = Math.min(100, (runningProcesses / Math.max(1, processesArray.length)) * 100 + Math.random() * 10);
      const memoryUsage = Math.min(100, 30 + Math.random() * 20);

      setCpuHistory((prev) => {
        const next = [...prev, cpuUsage];
        return next.slice(-MAX_HISTORY);
      });

      setMemoryHistory((prev) => {
        const next = [...prev, memoryUsage];
        return next.slice(-MAX_HISTORY);
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [processesArray]);

  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }, [sortField]);

  const handleKill = async () => {
    if (selectedPid === null) return;
    if (confirm(`Kill process ${selectedPid}?`)) {
      killProcess(selectedPid);
      setSelectedPid(null);
    }
  };

  const getProcessStateColor = (state: string): string => {
    switch (state) {
      case "running":
        return "text-green-400";
      case "ready":
        return "text-blue-400";
      case "blocked":
        return "text-yellow-400";
      case "zombie":
        return "text-red-400";
      default:
        return "text-gray-400";
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return "↕";
    return sortDirection === "asc" ? "↑" : "↓";
  };

  const filteredAndSortedProcesses = processesArray
    .filter((p) => {
      if (!searchText) return true;
      const searchLower = searchText.toLowerCase();
      return (
        p.pid.toString().includes(searchLower) ||
        p.name.toLowerCase().includes(searchLower) ||
        p.state.toLowerCase().includes(searchLower)
      );
    })
    .sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case "pid":
          comparison = a.pid - b.pid;
          break;
        case "name":
          comparison = a.name.localeCompare(b.name);
          break;
        case "state":
          comparison = a.state.localeCompare(b.state);
          break;
        case "cpu":
          comparison = (a.cpuUsage || 0) - (b.cpuUsage || 0);
          break;
        case "memory":
          comparison = (a.memoryUsage || 0) - (b.memoryUsage || 0);
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });

  const runningCount = processesArray.filter((p) => p.state === "running").length;
  const totalMemory = 1024 * 1024;
  const usedMemory = processesArray.reduce((acc, p) => acc + (p.memoryUsage || 0), 0);
  const freeMemory = totalMemory - usedMemory;

  const renderChart = (data: number[], label: string, color: string) => {
    const maxValue = Math.max(100, ...data);
    const width = 400;
    const height = 80;
    const padding = 10;

    const points = data.map((value, index) => {
      const x = padding + (index / Math.max(1, data.length - 1)) * (width - 2 * padding);
      const y = height - padding - (value / maxValue) * (height - 2 * padding);
      return `${x},${y}`;
    });

    return (
      <div className="bg-gray-800 rounded-lg p-3 border border-gray-700">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-300">{label}</span>
          <span className={`text-sm font-medium ${color}`}>
            {data.length > 0 ? data[data.length - 1].toFixed(1) : 0}%
          </span>
        </div>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-20">
          <defs>
            <linearGradient id={`gradient-${label}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={color === "text-green-400" ? "#4ade80" : "#60a5fa"} stopOpacity="0.3" />
              <stop offset="100%" stopColor={color === "text-green-400" ? "#4ade80" : "#60a5fa"} stopOpacity="0" />
            </linearGradient>
          </defs>
          {points.length > 1 && (
            <>
              <path
                d={`M${points.join(" L")}`}
                fill={`url(#gradient-${label})`}
                stroke="none"
              />
              <polyline
                points={points.join(" ")}
                fill="none"
                stroke={color === "text-green-400" ? "#4ade80" : "#60a5fa"}
                strokeWidth="2"
              />
            </>
          )}
        </svg>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 text-gray-200">
      <div className="grid grid-cols-2 gap-3 p-3 border-b border-gray-700 bg-gray-800/50">
        {renderChart(cpuHistory, "CPU Usage", "text-green-400")}
        {renderChart(memoryHistory, "Memory Usage", "text-blue-400")}
      </div>

      <div className="grid grid-cols-4 gap-4 p-3 bg-gray-800/30 border-b border-gray-700 text-sm">
        <div>
          <div className="text-xs text-gray-500 uppercase">Processes</div>
          <div className="text-lg font-medium">
            <span className="text-green-400">{runningCount}</span>
            <span className="text-gray-500"> / {processes.length}</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-gray-500 uppercase">Memory</div>
          <div className="text-lg font-medium">
            <span className="text-blue-400">{(usedMemory / 1024).toFixed(1)} MB</span>
            <span className="text-gray-500"> / {(totalMemory / 1024).toFixed(0)} MB</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-gray-500 uppercase">CPU</div>
          <div className="text-lg font-medium text-yellow-400">
            {cpuHistory.length > 0 ? cpuHistory[cpuHistory.length - 1].toFixed(1) : 0}%
          </div>
        </div>
        <div>
          <div className="text-xs text-gray-500 uppercase">Uptime</div>
          <div className="text-lg font-medium text-purple-400">∞</div>
        </div>
      </div>

      <div className="flex items-center gap-3 p-3 bg-gray-800/30 border-b border-gray-700">
        <div className="flex-1 relative">
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search processes..."
            className="w-full px-3 py-1.5 bg-gray-800 border border-gray-700 rounded text-sm focus:outline-none focus:border-blue-500"
          />
          {searchText && (
            <button
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
              onClick={() => setSearchText("")}
            >
              ✕
            </button>
          )}
        </div>
        <button
          className={`px-3 py-1.5 rounded text-sm transition-colors ${
            selectedPid !== null
              ? "bg-red-600 hover:bg-red-500 text-white"
              : "bg-gray-700 text-gray-500 cursor-not-allowed"
          }`}
          onClick={handleKill}
          disabled={selectedPid === null}
        >
          Kill Process
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-800 z-10">
            <tr className="text-left text-gray-400 border-b border-gray-700">
              <th
                className="px-3 py-2 font-medium cursor-pointer hover:text-gray-200 select-none"
                onClick={() => handleSort("pid")}
              >
                PID {getSortIcon("pid")}
              </th>
              <th
                className="px-3 py-2 font-medium cursor-pointer hover:text-gray-200 select-none"
                onClick={() => handleSort("name")}
              >
                Name {getSortIcon("name")}
              </th>
              <th
                className="px-3 py-2 font-medium cursor-pointer hover:text-gray-200 select-none"
                onClick={() => handleSort("state")}
              >
                State {getSortIcon("state")}
              </th>
              <th
                className="px-3 py-2 font-medium cursor-pointer hover:text-gray-200 select-none text-right"
                onClick={() => handleSort("cpu")}
              >
                CPU {getSortIcon("cpu")}
              </th>
              <th
                className="px-3 py-2 font-medium cursor-pointer hover:text-gray-200 select-none text-right"
                onClick={() => handleSort("memory")}
              >
                Memory {getSortIcon("memory")}
              </th>
              <th className="px-3 py-2 font-medium text-right">PPID</th>
              <th className="px-3 py-2 font-medium text-right">Priority</th>
            </tr>
          </thead>
          <tbody>
            {filteredAndSortedProcesses.map((process) => (
              <tr
                key={process.pid}
                className={`border-b border-gray-800 cursor-pointer transition-colors ${
                  selectedPid === process.pid
                    ? "bg-blue-600/20"
                    : "hover:bg-gray-800/50"
                }`}
                onClick={() => setSelectedPid(selectedPid === process.pid ? null : process.pid)}
              >
                <td className="px-3 py-1.5 font-mono text-gray-300">{process.pid}</td>
                <td className="px-3 py-1.5 font-medium">{process.name}</td>
                <td className="px-3 py-1.5">
                  <span className={`${getProcessStateColor(process.state)} capitalize`}>
                    {process.state}
                  </span>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <span className="text-green-400">{(process.cpuUsage || 0).toFixed(1)}%</span>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <span className="text-blue-400">{process.memoryUsage || 0} KB</span>
                </td>
                <td className="px-3 py-1.5 text-right text-gray-500">{process.parentPid}</td>
                <td className="px-3 py-1.5 text-right text-yellow-400">{process.priority}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-3 py-1.5 bg-gray-800 border-t border-gray-700 text-xs text-gray-400 flex items-center justify-between">
        <span>
          Showing {filteredAndSortedProcesses.length} of {processesArray.length} processes
        </span>
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-green-400" /> Running
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-blue-400" /> Ready
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-yellow-400" /> Blocked
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-red-400" /> Zombie
          </span>
        </div>
      </div>
    </div>
  );
}
