import type { CommandImplementation } from "../executor";
import { useProcessStore } from "@/store/processStore";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { DEFAULT_BLOCK_SIZE, TOTAL_BLOCKS, INIT_PID } from "@/lib/constants";
import type { ProcessState } from "@/lib/types";

function formatUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days > 1 ? "s" : ""}`);
  if (hours % 24 > 0) parts.push(`${hours % 24}:${(minutes % 60).toString().padStart(2, "0")}`);
  
  if (parts.length === 0) {
    return `${minutes % 60} min`;
  }
  return parts.join(", ");
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}K`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round(bytes / (1024 * 1024))}M`;
  return `${Math.round(bytes / (1024 * 1024 * 1024))}G`;
}

function stateToSymbol(state: ProcessState): string {
  switch (state) {
    case "running": return "R";
    case "ready": return "S";
    case "blocked": return "D";
    case "zombie": return "Z";
    default: return "?";
  }
}

export const ps: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  const showAll = args.includes("-e") || args.includes("-A");
  const fullFormat = args.includes("-f") || args.includes("-l");
  const processTree = args.includes("ax") || args.includes("-H");

  const processes = processStore.getProcessTree();
  
  let filtered = processes;
  if (!showAll) {
    filtered = processes.filter((p) => 
      p.pid === context.process.pid || 
      p.ppid === context.process.pid ||
      p.pid === INIT_PID
    );
  }

  if (fullFormat) {
    context.stdout("UID        PID  PPID  C STIME TTY          TIME CMD\n");
    for (const proc of filtered) {
      const uid = context.process.env.USER || "root";
      const cpuTime = Math.floor(proc.cpuTime / 1000);
      const minutes = Math.floor(cpuTime / 60);
      const seconds = cpuTime % 60;
      const timeStr = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
      
      const indent = processTree ? "  ".repeat(Math.floor(proc.pid / 10) % 4) : "";
      context.stdout(
        `${uid.slice(0, 8).padEnd(8)} ` +
        `${proc.pid.toString().padEnd(5)} ` +
        `${proc.ppid.toString().padEnd(5)} ` +
        `0 ${stateToSymbol(proc.state)} - - ${timeStr} ${indent}${proc.name}\n`
      );
    }
  } else {
    context.stdout("  PID TTY          TIME CMD\n");
    for (const proc of filtered) {
      const cpuTime = Math.floor(proc.cpuTime / 1000);
      const minutes = Math.floor(cpuTime / 60);
      const seconds = cpuTime % 60;
      const timeStr = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
      
      context.stdout(
        `${proc.pid.toString().padStart(5)} pts/0     ${timeStr} ${proc.name}\n`
      );
    }
  }

  return 0;
};

export const top: CommandImplementation = async (args, context) => {
  const processStore = useProcessStore.getState();
  const fileSystemStore = useFileSystemStore.getState();
  const iterations = args.includes("-n") ? parseInt(args[args.indexOf("-n") + 1] || "1") : 1;

  for (let i = 0; i < iterations; i++) {
    const uptime = formatUptime(processStore.uptime);
    const processes = processStore.getProcessTree();
    const running = processes.filter((p) => p.state === "running").length;
    const sleeping = processes.filter((p) => p.state === "ready" || p.state === "blocked").length;
    const zombie = processes.filter((p) => p.state === "zombie").length;

    const totalMem = 1024 * 1024 * 4;
    const usedMem = processes.reduce((sum, p) => sum + p.memoryUsed, 0);
    const freeMem = totalMem - usedMem;

    const { superblock } = fileSystemStore;

    context.stdout(`top - ${new Date().toLocaleTimeString()} up ${uptime}, 0 users, load average: 0.00, 0.00, 0.00\n`);
    context.stdout(`Tasks: ${processes.length} total, ${running} running, ${sleeping} sleeping, 0 stopped, ${zombie} zombie\n`);
    context.stdout(`%Cpu(s):  1.0 us,  0.5 sy,  0.0 ni, 98.0 id,  0.0 wa,  0.0 hi,  0.0 si,  0.5 st\n`);
    context.stdout(`MiB Mem :   ${Math.floor(totalMem / 1024 / 1024)} total,   ${Math.floor(freeMem / 1024 / 1024)} free,   ${Math.floor(usedMem / 1024 / 1024)} used,        0 buff/cache\n`);
    context.stdout(`MiB Swap:        0 total,        0 free,        0 used.   ${Math.floor(freeMem / 1024 / 1024)} avail Mem\n`);
    context.stdout("\n");
    context.stdout("  PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n");

    const sortedProcesses = [...processes]
      .filter((p) => p.state !== "zombie")
      .sort((a, b) => b.cpuTime - a.cpuTime)
      .slice(0, 15);

    for (const proc of sortedProcesses) {
      const cpuPercent = proc.cpuTime > 0 ? Math.min(100, Math.round(proc.cpuTime / 100)) : 0;
      const memPercent = Math.round((proc.memoryUsed / totalMem) * 100);
      const timeMs = proc.cpuTime;
      const timeStr = `${Math.floor(timeMs / 1000 / 60)}:${(Math.floor(timeMs / 1000) % 60).toString().padStart(2, "0")}.${Math.floor((timeMs % 1000) / 10).toString().padStart(2, "0")}`;

      context.stdout(
        `${proc.pid.toString().padStart(5)} ` +
        `${(context.process.env.USER || "root").slice(0, 7).padEnd(8)} ` +
        `${(20 + proc.nice).toString().padStart(3)} ` +
        `${proc.nice.toString().padStart(3)} ` +
        `${formatSize(proc.memoryUsed * 4).padEnd(7)} ` +
        `${formatSize(proc.memoryUsed).padEnd(6)} ` +
        `0 S ` +
        `${cpuPercent.toString().padStart(5)} ` +
        `${memPercent.toString().padStart(5)} ` +
        `${timeStr.padStart(9)} ` +
        `${proc.name}\n`
      );
    }

    if (i < iterations - 1) {
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  return 0;
};

export const free: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  const showHuman = args.includes("-h") || args.includes("--human");
  
  const totalMem = 4 * 1024 * 1024 * 1024;
  const processes = processStore.getProcessTree();
  const usedMem = processes.reduce((sum, p) => sum + p.memoryUsed, 0);
  const freeMem = totalMem - usedMem;
  const buffers = 10 * 1024 * 1024;
  const cached = 50 * 1024 * 1024;
  const shared = 5 * 1024 * 1024;

  const format = showHuman ? formatSize : (n: number) => (n / 1024).toFixed(0);

  context.stdout("               total        used        free      shared  buff/cache   available\n");
  context.stdout(
    `Mem:       ${format(totalMem).padEnd(11)} ` +
    `${format(usedMem).padEnd(11)} ` +
    `${format(freeMem - buffers - cached).padEnd(11)} ` +
    `${format(shared).padEnd(10)} ` +
    `${format(buffers + cached).padEnd(11)} ` +
    `${format(freeMem).padEnd(10)}\n`
  );
  context.stdout(
    `Swap:      ${format(0).padEnd(11)} ` +
    `${format(0).padEnd(11)} ` +
    `${format(0).padEnd(11)}\n`
  );

  return 0;
};

export const df: CommandImplementation = (args, context) => {
  const fileSystemStore = useFileSystemStore.getState();
  const showHuman = args.includes("-h") || args.includes("--human");
  const showInodes = args.includes("-i");

  const { superblock, inodeTable } = fileSystemStore;
  const totalBlocks = superblock.totalBlocks;
  const freeBlocks = superblock.freeBlocks;
  const usedBlocks = totalBlocks - freeBlocks;
  const totalSize = totalBlocks * DEFAULT_BLOCK_SIZE;
  const usedSize = usedBlocks * DEFAULT_BLOCK_SIZE;
  const freeSize = freeBlocks * DEFAULT_BLOCK_SIZE;
  const percent = Math.round((usedBlocks / totalBlocks) * 100);

  const totalInodes = superblock.totalInodes;
  const freeInodes = superblock.freeInodes;
  const usedInodes = totalInodes - freeInodes;
  const inodePercent = Math.round((usedInodes / totalInodes) * 100);

  if (showInodes) {
    context.stdout("Filesystem     Inodes  IUsed  IFree IUse% Mounted on\n");
    context.stdout(
      `/dev/sda1      ${totalInodes.toString().padEnd(7)} ` +
      `${usedInodes.toString().padEnd(6)} ` +
      `${freeInodes.toString().padEnd(6)} ` +
      `${inodePercent}%`.padEnd(6) +
      ` /\n`
    );
  } else if (showHuman) {
    context.stdout("Filesystem      Size  Used Avail Use% Mounted on\n");
    context.stdout(
      `/dev/sda1       ${formatSize(totalSize).padEnd(5)} ` +
      `${formatSize(usedSize).padEnd(5)} ` +
      `${formatSize(freeSize).padEnd(5)} ` +
      `${percent}%`.padEnd(5) +
      ` /\n`
    );
  } else {
    context.stdout("Filesystem     1K-blocks      Used Available Use% Mounted on\n");
    context.stdout(
      `/dev/sda1      ${(totalSize / 1024).toString().padEnd(10)} ` +
      `${(usedSize / 1024).toString().padEnd(9)} ` +
      `${(freeSize / 1024).toString().padEnd(9)} ` +
      `${percent}%`.padEnd(5) +
      ` /\n`
    );
  }

  return 0;
};

export const whoami: CommandImplementation = (_args, context) => {
  context.stdout((context.process.env.USER || "root") + "\n");
  return 0;
};

export const uname: CommandImplementation = (args, context) => {
  const showAll = args.includes("-a") || args.includes("--all");
  const showKernel = args.includes("-s") || args.includes("--kernel-name") || args.length === 0;
  const showNode = args.includes("-n") || args.includes("--nodename");
  const showKernelRelease = args.includes("-r") || args.includes("--kernel-release");
  const showKernelVersion = args.includes("-v") || args.includes("--kernel-version");
  const showMachine = args.includes("-m") || args.includes("--machine");
  const showOS = args.includes("-o") || args.includes("--operating-system");

  const kernelName = "MiniOS";
  const nodeName = "localhost";
  const kernelRelease = "1.0.0-minios";
  const kernelVersion = `#1 SMP ${new Date().toDateString()}`;
  const machine = "x86_64";
  const os = "GNU/Linux";

  if (showAll || args.includes("-a")) {
    context.stdout(`${kernelName} ${nodeName} ${kernelRelease} ${kernelVersion} ${machine} ${os}\n`);
    return 0;
  }

  const parts: string[] = [];
  if (showKernel || args.length === 0) parts.push(kernelName);
  if (showNode) parts.push(nodeName);
  if (showKernelRelease) parts.push(kernelRelease);
  if (showKernelVersion) parts.push(kernelVersion);
  if (showMachine) parts.push(machine);
  if (showOS) parts.push(os);

  context.stdout(parts.join(" ") + "\n");
  return 0;
};
