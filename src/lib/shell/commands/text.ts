import type { CommandImplementation, ExecutionContext } from "../executor";
import { useFileSystemStore } from "@/store/fileSystemStore";

function resolvePath(path: string, cwd: string): string {
  if (path.startsWith("/")) {
    return path;
  }
  return cwd.endsWith("/") ? cwd + path : cwd + "/" + path;
}

export const grep: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  let pattern = "";
  const files: string[] = [];
  let ignoreCase = false;
  let invertMatch = false;
  let showLineNumbers = false;
  let countOnly = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-i" || arg === "--ignore-case") {
      ignoreCase = true;
    } else if (arg === "-v" || arg === "--invert-match") {
      invertMatch = true;
    } else if (arg === "-n" || arg === "--line-number") {
      showLineNumbers = true;
    } else if (arg === "-c" || arg === "--count") {
      countOnly = true;
    } else if (arg.startsWith("-") && arg.length > 1) {
      for (let j = 1; j < arg.length; j++) {
        const flag = arg[j];
        if (flag === "i") ignoreCase = true;
        if (flag === "v") invertMatch = true;
        if (flag === "n") showLineNumbers = true;
        if (flag === "c") countOnly = true;
      }
    } else if (!pattern) {
      pattern = arg;
    } else {
      files.push(arg);
    }
  }

  if (!pattern) {
    context.stderr("bash: grep: missing pattern\n");
    return 1;
  }

  const processContent = (content: string, filename?: string): number => {
    const flags = ignoreCase ? "gi" : "g";
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, flags);
    } catch {
      regex = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags);
    }

    const lines = content.split("\n");
    let matchCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const matches = line.match(regex);
      const hasMatch = matches !== null;
      const shouldPrint = invertMatch ? !hasMatch : hasMatch;

      if (shouldPrint) {
        matchCount++;
        if (!countOnly) {
          let prefix = "";
          if (files.length > 1 && filename) {
            prefix += filename + ":";
          }
          if (showLineNumbers) {
            prefix += (i + 1) + ":";
          }
          context.stdout(prefix + line + "\n");
        }
      }
    }

    if (countOnly) {
      let prefix = "";
      if (files.length > 1 && filename) {
        prefix = filename + ":";
      }
      context.stdout(prefix + matchCount + "\n");
    }

    return matchCount > 0 ? 0 : 1;
  };

  if (files.length === 0) {
    if (context.stdin) {
      return processContent(context.stdin);
    }
    return 1;
  }

  let anyMatch = false;
  for (const filePath of files) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: grep: ${filePath}: No such file or directory\n`);
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      continue;
    }

    const content = fs.readFile(ino);
    const result = processContent(content, filePath);
    if (result === 0) anyMatch = true;
  }

  return anyMatch ? 0 : 1;
};

export const wc: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  let countLines = false;
  let countWords = false;
  let countChars = false;
  let countBytes = false;
  const files: string[] = [];

  for (const arg of args) {
    if (arg === "-l" || arg === "--lines") {
      countLines = true;
    } else if (arg === "-w" || arg === "--words") {
      countWords = true;
    } else if (arg === "-c" || arg === "--bytes") {
      countBytes = true;
    } else if (arg === "-m" || arg === "--chars") {
      countChars = true;
    } else if (arg.startsWith("-") && arg.length > 1) {
      for (let j = 1; j < arg.length; j++) {
        const flag = arg[j];
        if (flag === "l") countLines = true;
        if (flag === "w") countWords = true;
        if (flag === "c") countBytes = true;
        if (flag === "m") countChars = true;
      }
    } else {
      files.push(arg);
    }
  }

  if (!countLines && !countWords && !countChars && !countBytes) {
    countLines = true;
    countWords = true;
    countBytes = true;
  }

  const processContent = (content: string, filename?: string) => {
    const lines = content === "" ? 0 : content.split("\n").length - (content.endsWith("\n") ? 1 : 0);
    const words = content.split(/\s+/).filter((w) => w !== "").length;
    const bytes = new TextEncoder().encode(content).length;
    const chars = content.length;

    let output = "";
    if (countLines) output += `${lines}\t`;
    if (countWords) output += `${words}\t`;
    if (countChars) output += `${chars}\t`;
    if (countBytes) output += `${bytes}\t`;
    if (filename) output += filename;

    context.stdout(output.trim() + "\n");

    return { lines, words, bytes, chars };
  };

  if (files.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  let totalLines = 0;
  let totalWords = 0;
  let totalBytes = 0;
  let totalChars = 0;

  for (const filePath of files) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: wc: ${filePath}: No such file or directory\n`);
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      context.stderr(`bash: wc: ${filePath}: Is a directory\n`);
      continue;
    }

    const content = fs.readFile(ino);
    const counts = processContent(content, filePath);
    totalLines += counts.lines;
    totalWords += counts.words;
    totalBytes += counts.bytes;
    totalChars += counts.chars;
  }

  if (files.length > 1) {
    let output = "";
    if (countLines) output += `${totalLines}\t`;
    if (countWords) output += `${totalWords}\t`;
    if (countChars) output += `${totalChars}\t`;
    if (countBytes) output += `${totalBytes}\t`;
    output += "total";
    context.stdout(output + "\n");
  }

  return 0;
};

export const sort: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const files: string[] = [];
  let reverse = false;
  let unique = false;
  let numericSort = false;

  for (const arg of args) {
    if (arg === "-r" || arg === "--reverse") {
      reverse = true;
    } else if (arg === "-u" || arg === "--unique") {
      unique = true;
    } else if (arg === "-n" || arg === "--numeric-sort") {
      numericSort = true;
    } else if (arg.startsWith("-") && arg.length > 1) {
      for (let j = 1; j < arg.length; j++) {
        const flag = arg[j];
        if (flag === "r") reverse = true;
        if (flag === "u") unique = true;
        if (flag === "n") numericSort = true;
      }
    } else {
      files.push(arg);
    }
  }

  const processContent = (content: string) => {
    let lines = content.split("\n");
    if (lines[lines.length - 1] === "") lines.pop();

    if (numericSort) {
      lines.sort((a, b) => {
        const numA = parseFloat(a) || 0;
        const numB = parseFloat(b) || 0;
        return reverse ? numB - numA : numA - numB;
      });
    } else {
      lines.sort((a, b) => {
        const result = a.localeCompare(b);
        return reverse ? -result : result;
      });
    }

    if (unique) {
      lines = [...new Set(lines)];
    }

    for (const line of lines) {
      context.stdout(line + "\n");
    }
  };

  if (files.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  for (const filePath of files) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: sort: ${filePath}: No such file or directory\n`);
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      continue;
    }

    const content = fs.readFile(ino);
    processContent(content);
  }

  return 0;
};

export const uniq: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const files: string[] = [];
  let count = false;
  let skipFirst = 0;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-c" || arg === "--count") {
      count = true;
    } else if (arg.startsWith("-") && /^-\d+$/.test(arg)) {
      skipFirst = parseInt(arg.substring(1));
    } else if (!arg.startsWith("-")) {
      files.push(arg);
    }
  }

  const processContent = (content: string) => {
    const lines = content.split("\n");
    if (lines[lines.length - 1] === "") lines.pop();

    const result: { line: string; count: number }[] = [];
    let currentLine = "";
    let currentCount = 0;

    for (const line of lines) {
      const processedLine = skipFirst > 0 ? line.substring(skipFirst) : line;
      
      if (processedLine === currentLine && currentLine !== "") {
        currentCount++;
      } else {
        if (currentLine !== "") {
          result.push({ line: currentLine, count: currentCount });
        }
        currentLine = processedLine;
        currentCount = 1;
      }
    }
    if (currentLine !== "") {
      result.push({ line: currentLine, count: currentCount });
    }

    for (const item of result) {
      if (count) {
        context.stdout(`${item.count.toString().padStart(4, " ")} ${item.line}\n`);
      } else {
        context.stdout(item.line + "\n");
      }
    }
  };

  if (files.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  for (const filePath of files) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: uniq: ${filePath}: No such file or directory\n`);
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      continue;
    }

    const content = fs.readFile(ino);
    processContent(content);
  }

  return 0;
};

export const sed: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const files: string[] = [];
  let script = "";

  for (const arg of args) {
    if (arg.startsWith("-e") || arg.startsWith("--expression=")) {
      const expr = arg.startsWith("-e") ? (arg.length > 2 ? arg.substring(2) : "") : arg.substring(13);
      script = expr;
    } else if (arg.startsWith("-") && arg !== "-n") {
      continue;
    } else if (!script && (arg.includes("s/") || arg.includes("d/") || arg.includes("p/"))) {
      script = arg;
    } else {
      files.push(arg);
    }
  }

  const processContent = (content: string) => {
    const lines = content.split("\n");
    if (lines[lines.length - 1] === "") lines.pop();

    for (let lineNum = 0; lineNum < lines.length; lineNum++) {
      let line = lines[lineNum];
      let printLine = true;

      if (script) {
        if (script.startsWith("s/")) {
          const parts = script.split("/");
          if (parts.length >= 4) {
            const pattern = parts[1];
            const replacement = parts[2];
            const flags = parts[3] || "";

            try {
              const regexFlags = flags.includes("g") ? "gi" : "i";
              const regex = new RegExp(pattern, regexFlags);
              line = line.replace(regex, replacement.replace(/\\&/g, "$&"));
            } catch {
              line = line.split(pattern).join(replacement);
            }
          }
        } else if (script.startsWith("d/")) {
          const parts = script.split("/");
          if (parts.length >= 3) {
            const pattern = parts[1];
            try {
              const regex = new RegExp(pattern);
              if (regex.test(line)) {
                printLine = false;
              }
            } catch {
              if (line.includes(pattern)) {
                printLine = false;
              }
            }
          }
        }
      }

      if (printLine) {
        context.stdout(line + "\n");
      }
    }
  };

  if (files.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  for (const filePath of files) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: sed: ${filePath}: No such file or directory\n`);
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      continue;
    }

    const content = fs.readFile(ino);
    processContent(content);
  }

  return 0;
};

export const echo: CommandImplementation = (args, context) => {
  let enableEscape = false;
  let noNewline = false;
  const outputArgs: string[] = [];

  for (const arg of args) {
    if (arg === "-e") {
      enableEscape = true;
    } else if (arg === "-E") {
      enableEscape = false;
    } else if (arg === "-n") {
      noNewline = true;
    } else {
      outputArgs.push(arg);
    }
  }

  let output = outputArgs.join(" ");

  if (enableEscape) {
    output = output
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t")
      .replace(/\\r/g, "\r")
      .replace(/\\b/g, "\b")
      .replace(/\\f/g, "\f")
      .replace(/\\\\/g, "\\");
  }

  context.stdout(output);
  if (!noNewline) {
    context.stdout("\n");
  }

  return 0;
};
