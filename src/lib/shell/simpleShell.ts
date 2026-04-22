import { useFileSystemStore } from "@/store/fileSystemStore";
import { useProcessStore } from "@/store/processStore";
import * as commands from "./commands";

const COMMAND_REGISTRY: Record<string, typeof commands.ls> = {
  ...commands,
};

export interface ShellContext {
  cwd: string;
  env: Record<string, string>;
}

export interface CommandResult {
  stdout: string[];
  stderr: string[];
  newCwd?: string;
  newEnv?: Record<string, string>;
  exitCode: number;
}

function parseArgs(input: string): string[] {
  const args: string[] = [];
  let current = "";
  let inQuote: string | null = null;
  let i = 0;

  while (i < input.length) {
    const char = input[i];

    if (inQuote) {
      if (char === inQuote) {
        args.push(current);
        current = "";
        inQuote = null;
      } else if (char === "\\" && i + 1 < input.length) {
        const next = input[i + 1];
        if (next === inQuote || next === "\\") {
          current += next;
          i++;
        } else {
          current += char;
        }
      } else {
        current += char;
      }
      i++;
    } else {
      if (/\s/.test(char)) {
        if (current) {
          args.push(current);
          current = "";
        }
        while (i < input.length && /\s/.test(input[i])) {
          i++;
        }
      } else if (char === '"' || char === "'") {
        if (current) {
          args.push(current);
          current = "";
        }
        inQuote = char;
        i++;
      } else if (char === "\\" && i + 1 < input.length) {
        current += input[i + 1];
        i += 2;
      } else {
        current += char;
        i++;
      }
    }
  }

  if (current) {
    args.push(current);
  }

  return args;
}

function expandVariables(
  args: string[],
  context: ShellContext
): string[] {
  return args.map((arg) => {
    return arg.replace(/\$(\w+)/g, (_, name) => {
      if (name === "HOME") {
        return "/home/root";
      }
      return context.env[name] || "";
    });
  });
}

export async function executeCommand(
  input: string,
  context: ShellContext
): Promise<CommandResult> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  let exitCode = 0;
  let newCwd = context.cwd;
  let newEnv = { ...context.env };

  try {
    const trimmed = input.trim();
    if (!trimmed) {
      return { stdout, stderr, exitCode };
    }

    const args = expandVariables(parseArgs(trimmed), context);
    if (args.length === 0) {
      return { stdout, stderr, exitCode };
    }

    const command = args[0];
    const cmdArgs = args.slice(1);

    if (command === "cd") {
      const target = cmdArgs[0] || "/home/root";
      const fsStore = useFileSystemStore.getState();
      const targetPath = target.startsWith("/")
        ? target
        : context.cwd === "/"
        ? `/${target}`
        : `${context.cwd}/${target}`;

      const inode = await fsStore.pathToInode(targetPath);
      if (!inode) {
        stderr.push(`bash: cd: ${target}: No such file or directory`);
        exitCode = 1;
      } else {
        const inodeData = await fsStore.getInode(inode);
        if (inodeData?.type !== "directory") {
          stderr.push(`bash: cd: ${target}: Not a directory`);
          exitCode = 1;
        } else {
          newCwd = targetPath;
        }
      }
    } else if (command === "echo") {
      stdout.push(cmdArgs.join(" "));
    } else if (command === "pwd") {
      stdout.push(context.cwd);
    } else if (command === "ls") {
      const fsStore = useFileSystemStore.getState();
      const showAll = cmdArgs.includes("-a") || cmdArgs.includes("-la") || cmdArgs.includes("-al");
      const showLong = cmdArgs.includes("-l") || cmdArgs.includes("-la") || cmdArgs.includes("-al");

      let targetDir = context.cwd;
      const pathArg = cmdArgs.find((a) => !a.startsWith("-"));
      if (pathArg) {
        targetDir = pathArg.startsWith("/")
          ? pathArg
          : context.cwd === "/"
          ? `/${pathArg}`
          : `${context.cwd}/${pathArg}`;
      }

      const dirInode = await fsStore.pathToInode(targetDir);
      if (!dirInode) {
        stderr.push(`ls: cannot access '${cmdArgs.find((a) => !a.startsWith("-")) || targetDir}': No such file or directory`);
        exitCode = 1;
      } else {
        const entries = await fsStore.listDirectory(targetDir);
        if (!entries) {
          stderr.push(`ls: cannot access '${targetDir}': Not a directory`);
          exitCode = 1;
        } else {
          const sorted = entries
            .filter((e) => showAll || !e.name.startsWith("."))
            .sort((a, b) => a.name.localeCompare(b.name));

          if (showLong) {
            for (const entry of sorted) {
              const inodeData = entry.inode;
              const perm = inodeData?.permissions || 0o644;
              const typeChar = inodeData.type === "directory" ? "d" : inodeData.type === "symlink" ? "l" : "-";
              
              const ownerPerms = ((perm >> 6) & 0o7);
              const groupPerms = ((perm >> 3) & 0o7);
              const otherPerms = (perm & 0o7);
              
              const perms = [
                ownerPerms & 4 ? "r" : "-",
                ownerPerms & 2 ? "w" : "-",
                ownerPerms & 1 ? "x" : "-",
                groupPerms & 4 ? "r" : "-",
                groupPerms & 2 ? "w" : "-",
                groupPerms & 1 ? "x" : "-",
                otherPerms & 4 ? "r" : "-",
                otherPerms & 2 ? "w" : "-",
                otherPerms & 1 ? "x" : "-",
              ].join("");

              const date = new Date(inodeData?.mtime || 0).toLocaleDateString("en-US", {
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              });

              const nameDisplay = inodeData.type === "directory" ? `${entry.name}/` : entry.name;
              stdout.push(
                `${typeChar}${perms}  1 ${(inodeData?.owner || "root").padEnd(6)} ${(inodeData?.group || "root").padEnd(6)} ${String(inodeData?.size || 0).padStart(8)} ${date} ${nameDisplay}`
              );
            }
          } else {
            const displayNames = sorted.map((e) =>
              e.inode.type === "directory" ? `${e.name}/` : e.name
            );
            stdout.push(displayNames.join("  "));
          }
        }
      }
    } else if (command === "cat") {
      const fsStore = useFileSystemStore.getState();
      for (const fileName of cmdArgs) {
        const filePath = fileName.startsWith("/")
          ? fileName
          : context.cwd === "/"
          ? `/${fileName}`
          : `${context.cwd}/${fileName}`;

        const inode = await fsStore.pathToInode(filePath);
        if (!inode) {
          stderr.push(`cat: ${fileName}: No such file or directory`);
          exitCode = 1;
          continue;
        }
        const content = await fsStore.readFile(inode);
        stdout.push(content);
      }
    } else if (command === "whoami") {
      stdout.push("root");
    } else if (command === "help") {
      stdout.push("MiniOS Shell - Built-in Commands");
      stdout.push("====================================");
      stdout.push("");
      stdout.push("File Operations:");
      stdout.push("  ls, cd, pwd, mkdir, rmdir, touch");
      stdout.push("  rm, cp, mv, cat, head, tail, find");
      stdout.push("  chmod, chown");
      stdout.push("");
      stdout.push("Text Processing:");
      stdout.push("  grep, wc, sort, uniq, sed, echo");
      stdout.push("");
      stdout.push("System Information:");
      stdout.push("  ps, top, free, df, whoami, uname");
      stdout.push("");
      stdout.push("Process Control:");
      stdout.push("  kill, nice, bg, fg, jobs");
      stdout.push("");
      stdout.push("Shell Built-ins:");
      stdout.push("  history, export, env, clear, help, exit");
    } else if (command === "clear") {
    } else if (command === "export") {
      for (const arg of cmdArgs) {
        const eqIndex = arg.indexOf("=");
        if (eqIndex > 0) {
          const key = arg.substring(0, eqIndex);
          const value = arg.substring(eqIndex + 1);
          newEnv[key] = value;
        }
      }
    } else if (command === "env") {
      for (const [key, value] of Object.entries(newEnv)) {
        stdout.push(`${key}=${value}`);
      }
    } else if (command === "mkdir") {
      const fsStore = useFileSystemStore.getState();
      for (const dirName of cmdArgs) {
        const parentPath = context.cwd;
        const result = fsStore.createDirectory(parentPath, dirName, { 
          permissions: 0o755, 
          owner: "root", 
          group: "root" 
        });
        if (result === null) {
          stderr.push(`mkdir: cannot create directory '${dirName}': No such file or directory`);
          exitCode = 1;
        }
      }
    } else if (command === "rmdir") {
      const fsStore = useFileSystemStore.getState();
      for (const dirName of cmdArgs) {
        const fullPath = context.cwd === "/" ? `/${dirName}` : `${context.cwd}/${dirName}`;
        const result = fsStore.deleteFile(fullPath);
        if (!result) {
          stderr.push(`rmdir: failed to remove '${dirName}': No such file or directory`);
          exitCode = 1;
        }
      }
    } else if (command === "touch") {
      const fsStore = useFileSystemStore.getState();
      for (const fileName of cmdArgs) {
        const parentPath = context.cwd;
        const filePath = context.cwd === "/" ? `/${fileName}` : `${context.cwd}/${fileName}`;
        const existingInode = fsStore.pathToInode(filePath);
        if (!existingInode) {
          fsStore.createFile(parentPath, fileName, "file", { 
            permissions: 0o644, 
            owner: "root", 
            group: "root",
            content: "" 
          });
        }
      }
    } else if (command === "ps") {
      const processStore = useProcessStore.getState();
      stdout.push("  PID TTY          TIME CMD");
      for (const [pid, proc] of processStore.processes) {
        const time = Math.floor(proc.cpuTime / 1000);
        const mins = Math.floor(time / 60);
        const secs = time % 60;
        stdout.push(
          `${String(pid).padStart(5)} pts/0    ${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")} ${proc.name}`
        );
      }
    } else if (command === "uname") {
      const showAll = cmdArgs.includes("-a");
      if (showAll) {
        stdout.push("MiniOS minios 1.0.0 #1 SMP x86_64 GNU/Linux");
      } else {
        stdout.push("MiniOS");
      }
    } else if (command === "wc") {
      const fsStore = useFileSystemStore.getState();
      if (cmdArgs.length === 0) {
        stdout.push("  0  0  0");
      } else {
        for (const fileName of cmdArgs) {
          const filePath = fileName.startsWith("/")
            ? fileName
            : context.cwd === "/"
            ? `/${fileName}`
            : `${context.cwd}/${fileName}`;

          const inode = await fsStore.pathToInode(filePath);
          if (!inode) {
            stderr.push(`wc: ${fileName}: No such file or directory`);
            exitCode = 1;
            continue;
          }
          const content = await fsStore.readFile(inode);
          const lines = content ? content.split("\n").length : 0;
          const words = content ? content.split(/\s+/).filter((w) => w).length : 0;
          const chars = content ? content.length : 0;
          stdout.push(` ${String(lines).padStart(7)} ${String(words).padStart(6)} ${String(chars).padStart(6)} ${fileName}`);
        }
      }
    } else if (command === "grep") {
      const fsStore = useFileSystemStore.getState();
      const pattern = cmdArgs[0];
      const files = cmdArgs.slice(1);

      if (!pattern) {
        stderr.push("grep: missing pattern");
        exitCode = 1;
      } else if (files.length === 0) {
        stdout.push("(no input)");
      } else {
        let hasMatch = false;
        for (const fileName of files) {
          const filePath = fileName.startsWith("/")
            ? fileName
            : context.cwd === "/"
            ? `/${fileName}`
            : `${context.cwd}/${fileName}`;

          const inode = await fsStore.pathToInode(filePath);
          if (!inode) {
            stderr.push(`grep: ${fileName}: No such file or directory`);
            exitCode = 1;
            continue;
          }
          const content = await fsStore.readFile(inode);
          const lines = content.split("\n");
          const showLineNumbers = cmdArgs.includes("-n");
          const ignoreCase = cmdArgs.includes("-i");
          
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const matches = ignoreCase
              ? line.toLowerCase().includes(pattern.toLowerCase())
              : line.includes(pattern);
            if (matches) {
              hasMatch = true;
              if (showLineNumbers) {
                stdout.push(`${i + 1}:${line}`);
              } else {
                stdout.push(line);
              }
            }
          }
        }
        if (!hasMatch) {
          exitCode = 1;
        }
      }
    } else if (command === "history") {
      stdout.push("  1  help");
      stdout.push("  2  ls");
      stdout.push("  3  pwd");
    } else {
      stderr.push(`bash: ${command}: command not found`);
      stderr.push("Type 'help' to see available commands.");
      exitCode = 127;
    }
  } catch (error: any) {
    stderr.push(`Error: ${error?.message || "Unknown error"}`);
    exitCode = 1;
  }

  return {
    stdout,
    stderr,
    exitCode,
    newCwd: newCwd !== context.cwd ? newCwd : undefined,
    newEnv: JSON.stringify(newEnv) !== JSON.stringify(context.env) ? newEnv : undefined,
  };
}
