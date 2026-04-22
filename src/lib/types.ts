export type ProcessState = "running" | "ready" | "blocked" | "zombie";

export interface VirtualMemorySegment {
  base: number;
  limit: number;
  size: number;
  permissions: "r" | "rw" | "rwx";
}

export interface VirtualMemory {
  text: VirtualMemorySegment;
  data: VirtualMemorySegment;
  heap: VirtualMemorySegment;
  stack: VirtualMemorySegment;
}

export interface Process {
  pid: number;
  ppid: number;
  name: string;
  state: ProcessState;
  priority: number;
  nice: number;
  startTime: number;
  cpuTime: number;
  memoryUsed: number;
  virtualMemory: VirtualMemory;
  stdin: Pipe | null;
  stdout: Pipe | null;
  stderr: Pipe | null;
  cwd: string;
  env: Record<string, string>;
  children: number[];
  status: "foreground" | "background";
  exitCode: number | null;
}

export type FileType = "file" | "directory" | "symlink";

export interface Inode {
  ino: number;
  type: FileType;
  size: number;
  owner: string;
  group: string;
  permissions: number;
  ctime: number;
  mtime: number;
  atime: number;
  links: number;
  blocks: number[];
  symlinkTarget?: string;
}

export interface DirectoryEntry {
  name: string;
  ino: number;
}

export interface Directory {
  entries: DirectoryEntry[];
}

export interface Superblock {
  totalBlocks: number;
  freeBlocks: number;
  totalInodes: number;
  freeInodes: number;
  blockSize: number;
}

export interface FileSystemState {
  superblock: Superblock;
  inodeTable: Map<number, Inode>;
  blocks: Map<number, string>;
  freeBlockBitmap: Set<number>;
  nextIno: number;
  rootIno: number;
}

export interface Pipe {
  id: string;
  buffer: string;
  readEnd: number;
  writeEnd: number;
  isClosed: boolean;
}

export type Signal = "SIGHUP" | "SIGINT" | "SIGQUIT" | "SIGKILL" | "SIGTERM" | "SIGSTOP" | "SIGCONT";

export interface SignalHandler {
  processId: number;
  signal: Signal;
  handler: () => void;
}

export interface KernelState {
  processes: Map<number, Process>;
  readyQueue: number[];
  runningPid: number | null;
  nextPid: number;
  pipes: Map<string, Pipe>;
  timeSlice: number;
  tickCount: number;
  uptime: number;
}

export interface WindowState {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  zIndex: number;
  isMinimized: boolean;
  isMaximized: boolean;
  processId: number | null;
  appType: string;
  state: Record<string, unknown>;
}

export interface DesktopSettings {
  wallpaper: {
    type: "solid" | "gradient";
    color: string;
    gradient?: {
      start: string;
      end: string;
      angle: number;
    };
  };
  shell: {
    prompt: string;
    historySize: number;
  };
  terminal: {
    fontSize: number;
    fontFamily: string;
    cursorBlink: boolean;
  };
}
