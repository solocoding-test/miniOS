import type { ASTNode, SimpleCommand, Pipeline, AndOr, CommandList, Redirection } from "./parser";
import type { Process } from "@/lib/types";
import { useFileSystemStore } from "@/store/fileSystemStore";
import { useProcessStore } from "@/store/processStore";
import * as commands from "./commands";

export interface ExecutionContext {
  process: Process;
  stdin: string;
  stdout: (data: string) => void;
  stderr: (data: string) => void;
  exitCode: number;
  variables: Record<string, string>;
}

export type CommandImplementation = (
  args: string[],
  context: ExecutionContext
) => Promise<number> | number;

export const COMMAND_REGISTRY: Record<string, CommandImplementation> = {
  ...commands,
};

export async function executeAST(
  node: ASTNode,
  context: ExecutionContext
): Promise<number> {
  if (node.type === "list") {
    return executeCommandList(node, context);
  }
  if (node.type === "andor") {
    return executeAndOr(node, context);
  }
  if (node.type === "pipeline") {
    return executePipeline(node, context);
  }
  if (node.type === "simple") {
    return executeSimpleCommand(node, context);
  }
  return 1;
}

async function executeCommandList(
  node: CommandList,
  context: ExecutionContext
): Promise<number> {
  let lastExitCode = 0;
  for (const cmd of node.commands) {
    lastExitCode = await executeAST(cmd, context);
  }
  return lastExitCode;
}

async function executeAndOr(
  node: AndOr,
  context: ExecutionContext
): Promise<number> {
  const leftResult = await executeAST(node.left, context);
  
  if (node.operator === "AND") {
    if (leftResult === 0) {
      return executeAST(node.right, context);
    }
    return leftResult;
  } else {
    if (leftResult !== 0) {
      return executeAST(node.right, context);
    }
    return leftResult;
  }
}

async function executePipeline(
  node: Pipeline,
  context: ExecutionContext
): Promise<number> {
  if (node.commands.length === 0) return 0;
  if (node.commands.length === 1) {
    const first = node.commands[0];
    if (first.type === "simple") {
      return executeSimpleCommand(first, context);
    }
    return 1;
  }

  let inputBuffer = context.stdin;
  let lastExitCode = 0;

  for (let i = 0; i < node.commands.length; i++) {
    const cmd = node.commands[i];
    if (cmd.type !== "simple") continue;

    const isFirst = i === 0;
    const isLast = i === node.commands.length - 1;

    let outputBuffer = "";

    const cmdContext: ExecutionContext = {
      ...context,
      stdin: isFirst ? inputBuffer : outputBuffer,
      stdout: isLast 
        ? context.stdout 
        : (data) => { outputBuffer += data; },
      stderr: context.stderr,
      exitCode: 0,
      variables: { ...context.variables },
    };

    lastExitCode = await executeSimpleCommand(cmd, cmdContext);
    inputBuffer = outputBuffer;
  }

  return lastExitCode;
}

async function executeSimpleCommand(
  node: SimpleCommand,
  context: ExecutionContext
): Promise<number> {
  const fs = useFileSystemStore.getState();
  const process = context.process;

  const expandedArgs = node.args.map((arg) => expandVariables(arg, context));
  
  if (expandedArgs.length === 0) return 0;

  const commandName = expandedArgs[0];
  const args = expandedArgs.slice(1);

  let finalStdin = context.stdin;
  let finalStdout = context.stdout;
  let finalStderr = context.stderr;

  for (const redir of node.redirects) {
    if (redir.type === "in") {
      const inode = fs.pathToInode(redir.filename, process.cwd);
      if (inode === null) {
        context.stderr(`bash: ${redir.filename}: No such file or directory\n`);
        return 1;
      }
      finalStdin = fs.readFile(inode);
    } else if (redir.type === "out" || redir.type === "append") {
      const filePath = resolvePath(redir.filename, process.cwd);
      const existingInode = fs.pathToInode(filePath, process.cwd);
      
      if (existingInode === null) {
        const dirPath = filePath.substring(0, filePath.lastIndexOf("/")) || "/";
        const fileName = filePath.substring(filePath.lastIndexOf("/") + 1);
        const newIno = fs.createFile(dirPath, fileName, "file");
        if (newIno === null) {
          context.stderr(`bash: ${redir.filename}: Cannot create file\n`);
          return 1;
        }
      }

      const originalStdout = finalStdout;
      const isAppend = redir.type === "append";
      
      finalStdout = (data: string) => {
        const ino = fs.pathToInode(filePath, process.cwd);
        if (ino !== null) {
          const current = isAppend ? fs.readFile(ino) : "";
          fs.writeFile(ino, current + data);
        }
      };
    }
  }

  const executionContext: ExecutionContext = {
    ...context,
    stdin: finalStdin,
    stdout: finalStdout,
    stderr: finalStderr,
    variables: { ...context.variables },
  };

  if (commandName.startsWith("export ")) {
    const assignment = commandName.substring(7);
    const eqIndex = assignment.indexOf("=");
    if (eqIndex > 0) {
      const key = assignment.substring(0, eqIndex).trim();
      const value = assignment.substring(eqIndex + 1).trim();
      process.env[key] = expandVariables(value, context);
    }
    return 0;
  }

  if (commandName.includes("=") && !commandName.includes(" ")) {
    const eqIndex = commandName.indexOf("=");
    const key = commandName.substring(0, eqIndex);
    const value = commandName.substring(eqIndex + 1);
    executionContext.variables[key] = expandVariables(value, context);
    process.env[key] = expandVariables(value, context);
    return 0;
  }

  const command = COMMAND_REGISTRY[commandName];
  if (command) {
    try {
      const result = command(args, executionContext);
      return typeof result === "number" ? result : await result;
    } catch (e) {
      executionContext.stderr(`bash: ${commandName}: ${e}\n`);
      return 1;
    }
  }

  const scriptInode = fs.pathToInode(commandName, process.cwd);
  if (scriptInode !== null) {
    const scriptContent = fs.readFile(scriptInode);
    return executeScript(scriptContent, process, executionContext);
  }

  executionContext.stderr(`bash: ${commandName}: command not found\n`);
  return 127;
}

function expandVariables(value: string, context: ExecutionContext): string {
  return value.replace(/\$(\w+)/g, (_, name) => {
    if (name === "?" || name === "PIPESTATUS") {
      return String(context.exitCode);
    }
    return context.process.env[name] || context.variables[name] || "";
  }).replace(/\$\{(\w+)\}/g, (_, name) => {
    return context.process.env[name] || context.variables[name] || "";
  });
}

function resolvePath(path: string, cwd: string): string {
  if (path.startsWith("/")) {
    return path;
  }
  return cwd.endsWith("/") ? cwd + path : cwd + "/" + path;
}

async function executeScript(
  content: string,
  process: Process,
  context: ExecutionContext
): Promise<number> {
  const lines = content.split("\n");
  let exitCode = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const { parseCommand } = await import("./parser");
    const { ast, errors } = parseCommand(trimmed);

    if (errors.length > 0) {
      context.stderr(`bash: ${errors[0]}\n`);
      exitCode = 2;
      continue;
    }

    if (ast) {
      exitCode = await executeAST(ast, context);
    }
  }

  return exitCode;
}
