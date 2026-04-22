import type { CommandImplementation } from "../executor";
import { useProcessStore } from "@/store/processStore";
import type { Process } from "@/lib/types";

export const history: CommandImplementation = (args, context) => {
  const shellState = context.process.state as { history?: string[] } | undefined;
  const history = shellState?.history || [];
  
  const showNumbers = !args.includes("-c");
  const clearHistory = args.includes("-c");
  
  if (clearHistory) {
    context.process.state = { ...context.process.state, history: [] };
    return 0;
  }

  const offset = history.length > 500 ? history.length - 500 : 0;
  const displayHistory = history.slice(offset);

  for (let i = 0; i < displayHistory.length; i++) {
    const lineNum = offset + i + 1;
    if (showNumbers) {
      context.stdout(`${lineNum.toString().padStart(5)}  ${displayHistory[i]}\n`);
    } else {
      context.stdout(`${displayHistory[i]}\n`);
    }
  }

  return 0;
};

export const export_cmd: CommandImplementation = (args, context) => {
  const showAll = args.length === 0 || args.includes("-p");
  
  if (showAll && args.length === 0) {
    for (const [key, value] of Object.entries(context.process.env)) {
      context.stdout(`declare -x ${key}="${value}"\n`);
    }
    return 0;
  }

  for (const arg of args) {
    if (arg === "-p") continue;
    
    const eqIndex = arg.indexOf("=");
    if (eqIndex > 0) {
      const key = arg.substring(0, eqIndex);
      const value = arg.substring(eqIndex + 1);
      context.process.env[key] = value;
    } else if (arg) {
      const value = context.process.env[arg] || "";
      context.process.env[arg] = value;
    }
  }

  return 0;
};

export const env: CommandImplementation = (args, context) => {
  for (const [key, value] of Object.entries(context.process.env)) {
    context.stdout(`${key}=${value}\n`);
  }
  return 0;
};

export const clear: CommandImplementation = (_args, context) => {
  context.stdout("\x1b[H\x1b[2J");
  return 0;
};

export const help: CommandImplementation = (args, context) => {
  const commands = [
    { name: "ls", desc: "List directory contents" },
    { name: "cd", desc: "Change the current directory" },
    { name: "pwd", desc: "Print the current working directory" },
    { name: "mkdir", desc: "Create directories" },
    { name: "rmdir", desc: "Remove empty directories" },
    { name: "touch", desc: "Change file timestamps" },
    { name: "rm", desc: "Remove files or directories" },
    { name: "cp", desc: "Copy files and directories" },
    { name: "mv", desc: "Move (rename) files" },
    { name: "cat", desc: "Concatenate and display files" },
    { name: "head", desc: "Output the first part of files" },
    { name: "tail", desc: "Output the last part of files" },
    { name: "find", desc: "Search for files in a directory hierarchy" },
    { name: "chmod", desc: "Change file mode bits" },
    { name: "chown", desc: "Change file owner and group" },
    { name: "grep", desc: "Print lines matching a pattern" },
    { name: "wc", desc: "Print newline, word, and byte counts" },
    { name: "sort", desc: "Sort lines of text files" },
    { name: "uniq", desc: "Report or omit repeated lines" },
    { name: "sed", desc: "Stream editor for filtering and transforming text" },
    { name: "echo", desc: "Display a line of text" },
    { name: "ps", desc: "Report a snapshot of current processes" },
    { name: "top", desc: "Display Linux processes" },
    { name: "free", desc: "Display amount of free and used memory" },
    { name: "df", desc: "Report file system disk space usage" },
    { name: "whoami", desc: "Print effective user ID" },
    { name: "uname", desc: "Print system information" },
    { name: "kill", desc: "Send a signal to a process" },
    { name: "nice", desc: "Change process priority" },
    { name: "jobs", desc: "List active jobs" },
    { name: "bg", desc: "Move job to background" },
    { name: "fg", desc: "Move job to foreground" },
    { name: "history", desc: "Display or manipulate the history list" },
    { name: "export", desc: "Set export attribute for shell variables" },
    { name: "env", desc: "Display the environment" },
    { name: "clear", desc: "Clear the terminal screen" },
    { name: "exit", desc: "Exit the shell" },
  ];

  if (args.length > 0) {
    const cmd = args[0];
    const found = commands.find((c) => c.name === cmd);
    if (found) {
      context.stdout(`${found.name} - ${found.desc}\n`);
      return 0;
    } else {
      context.stderr(`bash: help: no help topics match '${cmd}'.  Try 'help help'.\n`);
      return 1;
    }
  }

  context.stdout("MiniOS Shell - Built-in Commands\n");
  context.stdout("====================================\n\n");
  context.stdout("File Operations:\n");
  for (const cmd of commands.slice(0, 15)) {
    context.stdout(`  ${cmd.name.padEnd(10)} ${cmd.desc}\n`);
  }
  context.stdout("\nText Processing:\n");
  for (const cmd of commands.slice(15, 22)) {
    context.stdout(`  ${cmd.name.padEnd(10)} ${cmd.desc}\n`);
  }
  context.stdout("\nSystem Information:\n");
  for (const cmd of commands.slice(22, 28)) {
    context.stdout(`  ${cmd.name.padEnd(10)} ${cmd.desc}\n`);
  }
  context.stdout("\nProcess Control:\n");
  for (const cmd of commands.slice(28, 33)) {
    context.stdout(`  ${cmd.name.padEnd(10)} ${cmd.desc}\n`);
  }
  context.stdout("\nShell Built-ins:\n");
  for (const cmd of commands.slice(33)) {
    context.stdout(`  ${cmd.name.padEnd(10)} ${cmd.desc}\n`);
  }

  return 0;
};

export const exit: CommandImplementation = (args, context) => {
  const processStore = useProcessStore.getState();
  let exitCode = 0;
  
  if (args.length > 0) {
    const code = parseInt(args[0]);
    if (!isNaN(code)) {
      exitCode = code & 0xff;
    }
  }

  processStore.kill(context.process.pid, "SIGTERM");
  context.process.exitCode = exitCode;
  
  return exitCode;
};
