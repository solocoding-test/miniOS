import type { CommandImplementation, ExecutionContext } from "../executor";
import { useProcessStore } from "@/store/processStore";
import type { Signal } from "@/lib/types";

const SIGNAL_NAMES: Record<string, Signal> = {
  "HUP": "SIGHUP",
  "INT": "SIGINT",
  "QUIT": "SIGQUIT",
  "KILL": "SIGKILL",
  "TERM": "SIGTERM",
  "STOP": "SIGSTOP",
  "CONT": "SIGCONT",
  "1": "SIGHUP",
  "2": "SIGINT",
  "3": "SIGQUIT",
  "9": "SIGKILL",
  "15": "SIGTERM",
  "17": "SIGSTOP",
  "19": "SIGSTOP",
  "18": "SIGCONT",
};

export const kill: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  let signal: Signal = "SIGTERM";
  const pids: number[] = [];
  const listSignals = args.includes("-l") || args.includes("--list");

  if (listSignals) {
    context.stdout(" 1) SIGHUP\t 2) SIGINT\t 3) SIGQUIT\t 4) SIGILL\t 5) SIGTRAP\n");
    context.stdout(" 6) SIGABRT\t 7) SIGBUS\t 8) SIGFPE\t 9) SIGKILL\t10) SIGUSR1\n");
    context.stdout("11) SIGSEGV\t12) SIGUSR2\t13) SIGPIPE\t14) SIGALRM\t15) SIGTERM\n");
    context.stdout("16) SIGSTKFLT\t17) SIGCHLD\t18) SIGCONT\t19) SIGSTOP\t20) SIGTSTP\n");
    context.stdout("21) SIGTTIN\t22) SIGTTOU\t23) SIGURG\t24) SIGXCPU\t25) SIGXFSZ\n");
    context.stdout("26) SIGVTALRM\t27) SIGPROF\t28) SIGWINCH\t29) SIGIO\t30) SIGPWR\n");
    context.stdout("31) SIGSYS\n");
    return 0;
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("-") && arg.length > 1) {
      const sigName = arg.substring(1).toUpperCase();
      if (SIGNAL_NAMES[sigName]) {
        signal = SIGNAL_NAMES[sigName];
      } else {
        const sigNum = parseInt(sigName);
        if (SIGNAL_NAMES[sigNum.toString()]) {
          signal = SIGNAL_NAMES[sigNum.toString()];
        }
      }
    } else {
      const pid = parseInt(arg);
      if (!isNaN(pid) && pid > 0) {
        pids.push(pid);
      }
    }
  }

  if (pids.length === 0) {
    context.stderr("bash: kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n");
    return 1;
  }

  for (const pid of pids) {
    const proc = processStore.getProcess(pid);
    if (!proc) {
      context.stderr(`bash: kill: (${pid}) - No such process\n`);
      return 1;
    }
    processStore.kill(pid, signal);
  }

  return 0;
};

export const nice: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  let adjustValue = 10;
  let targetPid: number | null = null;
  const isAdjust = args.includes("-n") || args.some((a) => /^-\d+$/.test(a));

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-n") {
      adjustValue = parseInt(args[i + 1] || "10");
      i++;
    } else if (/^-(\d+)$/.test(arg)) {
      adjustValue = parseInt(RegExp.$1);
    } else if (/^\d+$/.test(arg)) {
      targetPid = parseInt(arg);
    }
  }

  if (targetPid !== null) {
    const proc = processStore.getProcess(targetPid);
    if (!proc) {
      context.stderr(`bash: nice: ${targetPid}: No such process\n`);
      return 1;
    }
    
    const currentNice = proc.nice;
    const newNice = Math.max(-20, Math.min(19, currentNice + adjustValue));
    processStore.setProcessPriority(targetPid, newNice);
    
    return 0;
  }

  if (args.length === 0) {
    context.stdout("0\n");
    return 0;
  }

  return 0;
};

export const bg: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  const process = context.process;
  
  processStore.setProcessState(process.pid, "ready");
  process.status = "background";
  
  context.stdout(`[${process.pid}] ${process.name} &\n`);
  return 0;
};

export const fg: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  const process = context.process;
  
  process.status = "foreground";
  context.stdout(`${process.name}\n`);
  return 0;
};

export const jobs: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  const processes = processStore.getProcessTree();
  
  const activeProcesses = processes.filter((p) => 
    p.pid !== context.process.pid && 
    p.state !== "zombie" &&
    p.ppid === context.process.pid
  );

  if (activeProcesses.length === 0) {
    return 0;
  }

  for (let i = 0; i < activeProcesses.length; i++) {
    const proc = activeProcesses[i];
    const status = proc.status === "background" ? "Running" : "Stopped";
    context.stdout(`[${i + 1}] ${status}  ${proc.name}\n`);
  }

  return 0;
};
