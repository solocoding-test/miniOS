import { create } from "zustand";
import type { Process, KernelState, Signal } from "@/lib/types";
import {
  TIME_SLICE_MS,
  INIT_PID,
  MAX_PID,
  DEFAULT_ENV,
} from "@/lib/constants";

interface ProcessStore extends KernelState {
  onContextSwitch: (() => void) | null;
  
  init: () => void;
  createProcess: (
    options: Partial<{
      name: string;
      parentPid: number;
      ppid: number;
      cwd: string;
      env: Record<string, string>;
      priority: number;
    }>
  ) => Process;
  fork: (pid: number) => Process;
  kill: (pid: number, signal?: Signal) => void;
  setProcessState: (pid: number, state: Process["state"]) => void;
  setProcessPriority: (pid: number, nice: number) => void;
  tick: () => void;
  getProcess: (pid: number) => Process | undefined;
  getProcessTree: () => Process[];
  getRunningTime: (pid: number) => number;
  sendSignal: (pid: number, signal: Signal) => void;
  waitpid: (pid: number) => Promise<number>;
  setOnContextSwitch: (callback: (() => void) | null) => void;
}

const createVirtualMemory = () => ({
  text: { base: 0x00400000, limit: 0x00401000, size: 0x1000, permissions: "r" as const },
  data: { base: 0x00600000, limit: 0x00601000, size: 0x1000, permissions: "rw" as const },
  heap: { base: 0x00800000, limit: 0x00810000, size: 0x10000, permissions: "rw" as const },
  stack: { base: 0x7ff00000, limit: 0x80000000, size: 0x100000, permissions: "rw" as const },
});

export const useProcessStore = create<ProcessStore>((set, get) => ({
  processes: new Map(),
  readyQueue: [],
  runningPid: null,
  nextPid: INIT_PID,
  pipes: new Map(),
  timeSlice: TIME_SLICE_MS,
  tickCount: 0,
  uptime: 0,
  onContextSwitch: null,

  init: () => {
    const initProcess: Process = {
      pid: INIT_PID,
      ppid: 0,
      name: "init",
      state: "running",
      priority: 20,
      nice: 0,
      startTime: Date.now(),
      cpuTime: 0,
      memoryUsed: 4096,
      virtualMemory: createVirtualMemory(),
      stdin: null,
      stdout: null,
      stderr: null,
      cwd: "/",
      env: { ...DEFAULT_ENV },
      children: [],
      status: "foreground",
      exitCode: null,
    };

    set((state) => ({
      processes: new Map([[INIT_PID, initProcess]]),
      readyQueue: [INIT_PID],
      runningPid: INIT_PID,
      nextPid: INIT_PID + 1,
    }));
  },

  createProcess: (options = {}) => {
    const { nextPid, processes, getProcess } = get();
    const ppid = options.parentPid ?? options.ppid ?? 1;
    const parent = getProcess(ppid);
    const name = options.name || "unknown";

    const newPid = nextPid;
    const process: Process = {
      pid: newPid,
      ppid,
      name,
      state: "ready",
      priority: options.priority || 20,
      nice: 0,
      startTime: Date.now(),
      cpuTime: 0,
      memoryUsed: 4096,
      virtualMemory: createVirtualMemory(),
      stdin: null,
      stdout: null,
      stderr: null,
      cwd: options.cwd || parent?.cwd || "/",
      env: options.env ? { ...options.env } : { ...(parent?.env || DEFAULT_ENV) },
      children: [],
      status: "foreground",
      exitCode: null,
    };

    if (parent) {
      parent.children.push(newPid);
    }

    set((state) => {
      const newProcesses = new Map(state.processes);
      newProcesses.set(newPid, process);
      return {
        processes: newProcesses,
        readyQueue: [...state.readyQueue, newPid],
        nextPid: (state.nextPid % MAX_PID) + 1,
      };
    });

    return process;
  },

  fork: (pid) => {
    const { getProcess, createProcess } = get();
    const parent = getProcess(pid);
    if (!parent) {
      throw new Error(`Process ${pid} not found`);
    }

    return createProcess({
      name: parent.name,
      ppid: parent.pid,
      cwd: parent.cwd,
      env: { ...parent.env },
      priority: parent.priority,
    });
  },

  kill: (pid, signal = "SIGTERM") => {
    const { processes, readyQueue, runningPid } = get();
    const process = processes.get(pid);

    if (!process || process.state === "zombie") {
      return;
    }

    if (signal === "SIGKILL" || signal === "SIGTERM") {
      set((state) => {
        const newProcesses = new Map(state.processes);
        const proc = newProcesses.get(pid);
        if (proc) {
          proc.state = "zombie";
          proc.exitCode = signal === "SIGKILL" ? 137 : 143;
          
          if (proc.stdout) proc.stdout.isClosed = true;
          if (proc.stderr) proc.stderr.isClosed = true;
          if (proc.stdin) proc.stdin.isClosed = true;
        }

        return {
          processes: newProcesses,
          readyQueue: state.readyQueue.filter((p) => p !== pid),
          runningPid: state.runningPid === pid ? null : state.runningPid,
        };
      });
    } else if (signal === "SIGSTOP") {
      set((state) => {
        const newProcesses = new Map(state.processes);
        const proc = newProcesses.get(pid);
        if (proc) {
          proc.state = "blocked";
        }
        return {
          processes: newProcesses,
          readyQueue: state.readyQueue.filter((p) => p !== pid),
        };
      });
    } else if (signal === "SIGCONT") {
      set((state) => {
        const newProcesses = new Map(state.processes);
        const proc = newProcesses.get(pid);
        if (proc && proc.state === "blocked") {
          proc.state = "ready";
        }
        return {
          processes: newProcesses,
          readyQueue: proc && proc.state === "ready" 
            ? [...state.readyQueue, pid] 
            : state.readyQueue,
        };
      });
    }
  },

  setProcessState: (pid, state) => {
    set((s) => {
      const newProcesses = new Map(s.processes);
      const proc = newProcesses.get(pid);
      if (proc) {
        proc.state = state;
      }
      return { processes: newProcesses };
    });
  },

  setProcessPriority: (pid, nice) => {
    set((s) => {
      const newProcesses = new Map(s.processes);
      const proc = newProcesses.get(pid);
      if (proc) {
        proc.nice = Math.max(-20, Math.min(19, nice));
        proc.priority = 20 + proc.nice;
      }
      return { processes: newProcesses };
    });
  },

  tick: () => {
    const { processes, readyQueue, runningPid, onContextSwitch } = get();
    
    if (readyQueue.length === 0) {
      set((s) => ({
        tickCount: s.tickCount + 1,
        uptime: s.uptime + TIME_SLICE_MS,
      }));
      return;
    }

    set((state) => {
      const newProcesses = new Map(state.processes);
      let newReadyQueue = [...state.readyQueue];
      let newRunningPid = state.runningPid;
      let shouldSwitch = false;

      if (newRunningPid) {
        const currentProc = newProcesses.get(newRunningPid);
        if (currentProc) {
          currentProc.cpuTime += TIME_SLICE_MS;
          
          if (currentProc.state === "running") {
            currentProc.state = "ready";
            newReadyQueue.push(newRunningPid);
            shouldSwitch = true;
          }
        }
      }

      if (newReadyQueue.length > 0) {
        newReadyQueue.sort((a, b) => {
          const procA = newProcesses.get(a);
          const procB = newProcesses.get(b);
          if (!procA || !procB) return 0;
          return procA.priority - procB.priority;
        });

        newRunningPid = newReadyQueue.shift()!;
        const nextProc = newProcesses.get(newRunningPid);
        if (nextProc) {
          nextProc.state = "running";
        }

        if (shouldSwitch && onContextSwitch) {
          setTimeout(onContextSwitch, 0);
        }
      }

      return {
        processes: newProcesses,
        readyQueue: newReadyQueue,
        runningPid: newRunningPid,
        tickCount: state.tickCount + 1,
        uptime: state.uptime + TIME_SLICE_MS,
      };
    });
  },

  getProcess: (pid) => get().processes.get(pid),

  getProcessTree: () => Array.from(get().processes.values()),

  getRunningTime: (pid) => {
    const proc = get().processes.get(pid);
    return proc ? proc.cpuTime : 0;
  },

  sendSignal: (pid, signal) => get().kill(pid, signal),

  waitpid: async (pid) => {
    return new Promise((resolve) => {
      const check = () => {
        const proc = get().processes.get(pid);
        if (!proc || proc.state === "zombie") {
          resolve(proc?.exitCode || 0);
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  },

  setOnContextSwitch: (callback) => set({ onContextSwitch: callback }),
}));
