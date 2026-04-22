import type { CommandImplementation, ExecutionContext } from "../executor";
import { useFileSystemStore } from "@/store/fileSystemStore";
import type { Inode, FileType } from "@/lib/types";

function resolvePath(path: string, cwd: string): string {
  if (path.startsWith("/")) {
    return path;
  }
  return cwd.endsWith("/") ? cwd + path : cwd + "/" + path;
}

function formatPermissions(permissions: number, type: FileType): string {
  let result = type === "directory" ? "d" : type === "symlink" ? "l" : "-";
  
  const owner = (permissions >> 6) & 0o7;
  const group = (permissions >> 3) & 0o7;
  const other = permissions & 0o7;

  for (const perm of [owner, group, other]) {
    result += (perm & 0o4) ? "r" : "-";
    result += (perm & 0o2) ? "w" : "-";
    result += (perm & 0o1) ? "x" : "-";
  }

  return result;
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const month = date.toLocaleString("en-US", { month: "short" });
  const day = date.getDate().toString().padStart(2, " ");
  const hours = date.getHours().toString().padStart(2, "0");
  const mins = date.getMinutes().toString().padStart(2, "0");
  return `${month} ${day} ${hours}:${mins}`;
}

export const ls: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const showLong = args.includes("-l") || args.includes("-la") || args.includes("-al");
  const showAll = args.includes("-a") || args.includes("-la") || args.includes("-al");
  const pathArgs = args.filter((a) => !a.startsWith("-"));
  const targetPath = pathArgs[0] ? resolvePath(pathArgs[0], context.process.cwd) : context.process.cwd;

  const entries = fs.listDirectory(targetPath);
  if (!entries) {
    context.stderr(`ls: cannot access '${pathArgs[0] || targetPath}': No such file or directory\n`);
    return 1;
  }

  let maxLinks = 1;
  let maxSize = 1;
  let maxOwner = 0;
  let maxGroup = 0;

  if (showLong) {
    for (const { name, inode } of entries) {
      if (!showAll && name.startsWith(".")) continue;
      maxLinks = Math.max(maxLinks, inode.links);
      maxSize = Math.max(maxSize, inode.size);
      maxOwner = Math.max(maxOwner, inode.owner.length);
      maxGroup = Math.max(maxGroup, inode.group.length);
    }
  }

  for (const { name, inode } of entries) {
    if (!showAll && name.startsWith(".")) continue;

    if (showLong) {
      const perm = formatPermissions(inode.permissions, inode.type);
      const links = inode.links.toString().padStart(maxLinks.toString().length, " ");
      const owner = inode.owner.padEnd(maxOwner, " ");
      const group = inode.group.padEnd(maxGroup, " ");
      const size = inode.size.toString().padStart(maxSize.toString().length, " ");
      const date = formatDate(inode.mtime);
      
      let displayName = name;
      if (inode.type === "symlink" && inode.symlinkTarget) {
        displayName = `${name} -> ${inode.symlinkTarget}`;
      }

      context.stdout(`${perm} ${links} ${owner} ${group} ${size} ${date} ${displayName}\n`);
    } else {
      context.stdout(`${name}  `);
    }
  }

  if (!showLong && entries.length > 0) {
    context.stdout("\n");
  }

  return 0;
};

export const pwd: CommandImplementation = (_args, context) => {
  context.stdout(context.process.cwd + "\n");
  return 0;
};

export const cd: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  let target = args[0] || context.process.env.HOME || "/";
  
  if (target === "-") {
    const oldPwd = context.process.env.OLDPWD;
    if (oldPwd) {
      target = oldPwd;
    } else {
      context.stderr("bash: cd: OLDPWD not set\n");
      return 1;
    }
  }

  const resolvedPath = resolvePath(target, context.process.cwd);
  const ino = fs.pathToInode(resolvedPath, context.process.cwd);

  if (ino === null) {
    context.stderr(`bash: cd: ${args[0] || target}: No such file or directory\n`);
    return 1;
  }

  const inode = fs.getInode(ino);
  if (!inode || inode.type !== "directory") {
    context.stderr(`bash: cd: ${args[0] || target}: Not a directory\n`);
    return 1;
  }

  context.process.env.OLDPWD = context.process.cwd;
  
  let finalPath = resolvedPath;
  if (!finalPath.startsWith("/")) {
    finalPath = resolvePath(finalPath, context.process.cwd);
  }
  
  let parts = finalPath.split("/").filter((p) => p !== "");
  const normalized: string[] = [];
  for (const part of parts) {
    if (part === ".") continue;
    if (part === "..") {
      normalized.pop();
    } else {
      normalized.push(part);
    }
  }
  
  context.process.cwd = normalized.length === 0 ? "/" : "/" + normalized.join("/");
  context.process.env.PWD = context.process.cwd;

  return 0;
};

export const mkdir: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const createParents = args.includes("-p") || args.includes("--parents");
  const dirArgs = args.filter((a) => !a.startsWith("-"));

  if (dirArgs.length === 0) {
    context.stderr("bash: mkdir: missing operand\n");
    return 1;
  }

  for (const dirPath of dirArgs) {
    const resolved = resolvePath(dirPath, context.process.cwd);
    
    if (createParents) {
      const parts = resolved.split("/").filter((p) => p !== "");
      let currentPath = "/";
      
      for (const part of parts) {
        const fullPath = currentPath === "/" ? `/${part}` : `${currentPath}/${part}`;
        const ino = fs.pathToInode(fullPath, context.process.cwd);
        
        if (ino === null) {
          const parentDir = fullPath.substring(0, fullPath.lastIndexOf("/")) || "/";
          const name = fullPath.substring(fullPath.lastIndexOf("/") + 1);
          
          const result = fs.createDirectory(parentDir, name);
          if (result === null) {
            context.stderr(`bash: mkdir: cannot create directory '${dirPath}': No such file or directory\n`);
            return 1;
          }
        }
        currentPath = fullPath;
      }
    } else {
      const parentDir = resolved.substring(0, resolved.lastIndexOf("/")) || "/";
      const name = resolved.substring(resolved.lastIndexOf("/") + 1);
      
      const existing = fs.pathToInode(resolved, context.process.cwd);
      if (existing !== null) {
        context.stderr(`bash: mkdir: cannot create directory '${dirPath}': File exists\n`);
        return 1;
      }

      const result = fs.createDirectory(parentDir, name);
      if (result === null) {
        context.stderr(`bash: mkdir: cannot create directory '${dirPath}': No such file or directory\n`);
        return 1;
      }
    }
  }

  return 0;
};

export const rmdir: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const ignoreNonEmpty = args.includes("--ignore-fail-on-non-empty");

  for (const dirPath of args.filter((a) => !a.startsWith("-"))) {
    const resolved = resolvePath(dirPath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: rmdir: failed to remove '${dirPath}': No such file or directory\n`);
      return 1;
    }

    const inode = fs.getInode(ino);
    if (!inode || inode.type !== "directory") {
      context.stderr(`bash: rmdir: failed to remove '${dirPath}': Not a directory\n`);
      return 1;
    }

    const entries = fs.listDirectory(resolved);
    if (entries && entries.length > 2 && !ignoreNonEmpty) {
      context.stderr(`bash: rmdir: failed to remove '${dirPath}': Directory not empty\n`);
      return 1;
    }

    const result = fs.unlink(resolved);
    if (!result) {
      context.stderr(`bash: rmdir: failed to remove '${dirPath}': Operation not permitted\n`);
      return 1;
    }
  }

  return 0;
};

export const touch: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();

  if (args.length === 0) {
    context.stderr("bash: touch: missing operand\n");
    return 1;
  }

  for (const filePath of args) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      const parentDir = resolved.substring(0, resolved.lastIndexOf("/")) || "/";
      const name = resolved.substring(resolved.lastIndexOf("/") + 1);
      
      const result = fs.createFile(parentDir, name, "file");
      if (result === null) {
        context.stderr(`bash: touch: cannot touch '${filePath}': No such file or directory\n`);
        return 1;
      }
    } else {
      fs.updateInode(ino, { atime: Date.now(), mtime: Date.now() });
    }
  }

  return 0;
};

export const rm: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const recursive = args.includes("-r") || args.includes("-R") || args.includes("--recursive");
  const force = args.includes("-f") || args.includes("--force");
  const interactive = args.includes("-i") || args.includes("--interactive");
  const fileArgs = args.filter((a) => !a.startsWith("-"));

  if (fileArgs.length === 0) {
    if (!force) {
      context.stderr("bash: rm: missing operand\n");
      return 1;
    }
    return 0;
  }

  const removeRecursive = (path: string): boolean => {
    const ino = fs.pathToInode(path, context.process.cwd);
    if (ino === null) return true;

    const inode = fs.getInode(ino);
    if (!inode) return true;

    if (inode.type === "directory") {
      const entries = fs.listDirectory(path);
      if (entries) {
        for (const { name } of entries) {
          if (name === "." || name === "..") continue;
          const subPath = path === "/" ? `/${name}` : `${path}/${name}`;
          if (!removeRecursive(subPath)) return false;
        }
      }
    }

    return fs.unlink(path);
  };

  for (const filePath of fileArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      if (!force) {
        context.stderr(`bash: rm: cannot remove '${filePath}': No such file or directory\n`);
        return 1;
      }
      continue;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory" && !recursive) {
      context.stderr(`bash: rm: cannot remove '${filePath}': Is a directory\n`);
      return 1;
    }

    if (recursive) {
      if (!removeRecursive(resolved)) {
        context.stderr(`bash: rm: cannot remove '${filePath}': Operation not permitted\n`);
        return 1;
      }
    } else {
      const result = fs.unlink(resolved);
      if (!result) {
        context.stderr(`bash: rm: cannot remove '${filePath}': Operation not permitted\n`);
        return 1;
      }
    }
  }

  return 0;
};

export const cp: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const recursive = args.includes("-r") || args.includes("-R") || args.includes("--recursive");
  const fileArgs = args.filter((a) => !a.startsWith("-"));

  if (fileArgs.length < 2) {
    context.stderr("bash: cp: missing operand\n");
    return 1;
  }

  const sources = fileArgs.slice(0, -1);
  const dest = fileArgs[fileArgs.length - 1];
  const resolvedDest = resolvePath(dest, context.process.cwd);

  const copyFile = (sourcePath: string, destPath: string): boolean => {
    const sourceIno = fs.pathToInode(sourcePath, context.process.cwd);
    if (sourceIno === null) return false;

    const sourceInode = fs.getInode(sourceIno);
    if (!sourceInode) return false;

    if (sourceInode.type === "directory") {
      if (!recursive) {
        context.stderr(`bash: cp: omitting directory '${sourcePath}'\n`);
        return false;
      }

      const entries = fs.listDirectory(sourcePath);
      if (!entries) return false;

      const dirName = sourcePath.substring(sourcePath.lastIndexOf("/") + 1);
      const newDirPath = destPath.endsWith("/") ? `${destPath}${dirName}` : `${destPath}/${dirName}`;
      
      const destDirIno = fs.pathToInode(newDirPath, context.process.cwd);
      if (destDirIno === null) {
        const parentDir = newDirPath.substring(0, newDirPath.lastIndexOf("/")) || "/";
        const name = newDirPath.substring(newDirPath.lastIndexOf("/") + 1);
        const result = fs.createDirectory(parentDir, name);
        if (result === null) return false;
      }

      for (const { name } of entries) {
        if (name === "." || name === "..") continue;
        const subSource = sourcePath === "/" ? `/${name}` : `${sourcePath}/${name}`;
        if (!copyFile(subSource, newDirPath)) return false;
      }

      return true;
    }

    const content = fs.readFile(sourceIno);
    const destIno = fs.pathToInode(destPath, context.process.cwd);
    
    if (destIno !== null) {
      const destInode = fs.getInode(destIno);
      if (destInode?.type === "directory") {
        const fileName = sourcePath.substring(sourcePath.lastIndexOf("/") + 1);
        const newDestPath = destPath.endsWith("/") ? `${destPath}${fileName}` : `${destPath}/${fileName}`;
        return copyFile(sourcePath, newDestPath);
      }
    }

    const parentDir = destPath.substring(0, destPath.lastIndexOf("/")) || "/";
    const fileName = destPath.substring(destPath.lastIndexOf("/") + 1);
    
    const existingIno = fs.pathToInode(destPath, context.process.cwd);
    if (existingIno === null) {
      const result = fs.createFile(parentDir, fileName, "file", {
        content,
        permissions: sourceInode.permissions,
        owner: sourceInode.owner,
        group: sourceInode.group,
      });
      return result !== null;
    } else {
      fs.writeFile(existingIno, content);
      return true;
    }
  };

  for (const source of sources) {
    const resolvedSource = resolvePath(source, context.process.cwd);
    if (!copyFile(resolvedSource, resolvedDest)) {
      return 1;
    }
  }

  return 0;
};

export const mv: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const fileArgs = args.filter((a) => !a.startsWith("-"));

  if (fileArgs.length < 2) {
    context.stderr("bash: mv: missing operand\n");
    return 1;
  }

  const sources = fileArgs.slice(0, -1);
  const dest = fileArgs[fileArgs.length - 1];
  const resolvedDest = resolvePath(dest, context.process.cwd);

  const moveFile = (sourcePath: string, destPath: string): boolean => {
    const sourceIno = fs.pathToInode(sourcePath, context.process.cwd);
    if (sourceIno === null) return false;

    const destIno = fs.pathToInode(destPath, context.process.cwd);
    
    if (destIno !== null) {
      const destInode = fs.getInode(destIno);
      if (destInode?.type === "directory") {
        const fileName = sourcePath.substring(sourcePath.lastIndexOf("/") + 1);
        const newDestPath = destPath.endsWith("/") ? `${destPath}${fileName}` : `${destPath}/${fileName}`;
        return moveFile(sourcePath, newDestPath);
      }
    }

    const sourceParent = sourcePath.substring(0, sourcePath.lastIndexOf("/")) || "/";
    const sourceName = sourcePath.substring(sourcePath.lastIndexOf("/") + 1);
    const destParent = destPath.substring(0, destPath.lastIndexOf("/")) || "/";
    const destName = destPath.substring(destPath.lastIndexOf("/") + 1);

    if (sourceParent === destParent) {
      const entries = fs.listDirectory(sourceParent);
      if (!entries) return false;

      const dirIno = fs.pathToInode(sourceParent, context.process.cwd);
      if (dirIno === null) return false;

      fs.removeDirectoryEntry(dirIno, sourceName);
      
      const existingEntry = fs.lookupDirectory(dirIno, destName);
      if (existingEntry !== null) {
        fs.removeDirectoryEntry(dirIno, destName);
      }

      return fs.addDirectoryEntry(dirIno, destName, sourceIno);
    } else {
      const content = fs.readFile(sourceIno);
      const inode = fs.getInode(sourceIno);
      if (!inode) return false;

      const result = fs.createFile(destParent, destName, inode.type, {
        content,
        permissions: inode.permissions,
        owner: inode.owner,
        group: inode.group,
      });

      if (result === null) return false;

      fs.unlink(sourcePath);
      return true;
    }
  };

  for (const source of sources) {
    const resolvedSource = resolvePath(source, context.process.cwd);
    if (!moveFile(resolvedSource, resolvedDest)) {
      return 1;
    }
  }

  return 0;
};

export const cat: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  const fileArgs = args.filter((a) => !a.startsWith("-"));

  if (fileArgs.length === 0) {
    if (context.stdin) {
      context.stdout(context.stdin);
    }
    return 0;
  }

  for (const filePath of fileArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: cat: ${filePath}: No such file or directory\n`);
      return 1;
    }

    const inode = fs.getInode(ino);
    if (!inode) return 1;

    if (inode.type === "directory") {
      context.stderr(`bash: cat: ${filePath}: Is a directory\n`);
      return 1;
    }

    const content = fs.readFile(ino);
    context.stdout(content);
    if (!content.endsWith("\n") && content.length > 0) {
      context.stdout("\n");
    }
  }

  return 0;
};

export const head: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  let lineCount = 10;
  let byteCount: number | null = null;

  const remainingArgs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-n" || arg === "--lines") {
      lineCount = parseInt(args[i + 1]) || 10;
      i++;
    } else if (arg.startsWith("-n")) {
      lineCount = parseInt(arg.substring(2)) || 10;
    } else if (arg === "-c" || arg === "--bytes") {
      byteCount = parseInt(args[i + 1]) || 0;
      i++;
    } else if (arg.startsWith("-c")) {
      byteCount = parseInt(arg.substring(2)) || 0;
    } else if (!arg.startsWith("-")) {
      remainingArgs.push(arg);
    }
  }

  const processContent = (content: string) => {
    if (byteCount !== null) {
      context.stdout(content.substring(0, byteCount));
    } else {
      const lines = content.split("\n");
      const headLines = lines.slice(0, lineCount);
      context.stdout(headLines.join("\n"));
      if (headLines.length > 0) {
        context.stdout("\n");
      }
    }
  };

  if (remainingArgs.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  for (const filePath of remainingArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: head: ${filePath}: No such file or directory\n`);
      return 1;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      context.stderr(`bash: head: error reading '${filePath}': Is a directory\n`);
      return 1;
    }

    const content = fs.readFile(ino);
    processContent(content);
  }

  return 0;
};

export const tail: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();
  let lineCount = 10;

  const remainingArgs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-n" || arg === "--lines") {
      lineCount = parseInt(args[i + 1]) || 10;
      i++;
    } else if (arg.startsWith("-n")) {
      lineCount = parseInt(arg.substring(2)) || 10;
    } else if (arg.startsWith("-") && /^-\d+$/.test(arg)) {
      lineCount = parseInt(arg.substring(1)) || 10;
    } else if (!arg.startsWith("-")) {
      remainingArgs.push(arg);
    }
  }

  const processContent = (content: string) => {
    const lines = content.split("\n");
    const tailLines = lines.slice(Math.max(0, lines.length - lineCount));
    context.stdout(tailLines.join("\n"));
    if (tailLines.length > 0) {
      context.stdout("\n");
    }
  };

  if (remainingArgs.length === 0) {
    if (context.stdin) {
      processContent(context.stdin);
    }
    return 0;
  }

  for (const filePath of remainingArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: tail: ${filePath}: No such file or directory\n`);
      return 1;
    }

    const inode = fs.getInode(ino);
    if (inode?.type === "directory") {
      context.stderr(`bash: tail: error reading '${filePath}': Is a directory\n`);
      return 1;
    }

    const content = fs.readFile(ino);
    processContent(content);
  }

  return 0;
};

export const find: CommandImplementation = async (args, context) => {
  const fs = useFileSystemStore.getState();
  const paths: string[] = [];
  let namePattern: string | null = null;
  let typeFilter: string | null = null;
  let print0 = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "-name") {
      namePattern = args[i + 1];
      i++;
    } else if (arg === "-type") {
      typeFilter = args[i + 1];
      i++;
    } else if (arg === "-print0") {
      print0 = true;
    } else if (!arg.startsWith("-")) {
      paths.push(arg);
    }
  }

  if (paths.length === 0) {
    paths.push(".");
  }

  const matchPattern = (name: string, pattern: string): boolean => {
    const regex = new RegExp("^" + pattern.replace(/\./g, "\\.").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
    return regex.test(name);
  };

  const findRecursive = async (path: string): Promise<void> => {
    const resolved = resolvePath(path, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);
    
    if (ino === null) return;

    const inode = fs.getInode(ino);
    if (!inode) return;

    let matches = true;
    const fileName = resolved.substring(resolved.lastIndexOf("/") + 1) || resolved;

    if (namePattern) {
      matches = matchPattern(fileName, namePattern);
    }

    if (typeFilter) {
      const typeMap: Record<string, string> = { "f": "file", "d": "directory", "l": "symlink" };
      const expectedType = typeMap[typeFilter];
      if (expectedType && inode.type !== expectedType) {
        matches = false;
      }
    }

    if (matches) {
      context.stdout(resolved + (print0 ? "\0" : "\n"));
    }

    if (inode.type === "directory") {
      const entries = fs.listDirectory(resolved);
      if (entries) {
        for (const { name } of entries) {
          if (name === "." || name === "..") continue;
          const subPath = resolved === "/" ? `/${name}` : `${resolved}/${name}`;
          await findRecursive(subPath);
        }
      }
    }
  };

  for (const path of paths) {
    await findRecursive(path);
  }

  return 0;
};

export const chmod: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();

  if (args.length < 2) {
    context.stderr("bash: chmod: missing operand\n");
    return 1;
  }

  const modeArg = args[0];
  const fileArgs = args.slice(1);

  const parseMode = (modeStr: string): number | null => {
    if (/^[0-7]+$/.test(modeStr)) {
      return parseInt(modeStr, 8);
    }
    return null;
  };

  const mode = parseMode(modeArg);
  if (mode === null) {
    context.stderr(`bash: chmod: invalid mode: '${modeArg}'\n`);
    return 1;
  }

  for (const filePath of fileArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: chmod: cannot access '${filePath}': No such file or directory\n`);
      return 1;
    }

    fs.chmod(resolved, mode);
  }

  return 0;
};

export const chown: CommandImplementation = (args, context) => {
  const fs = useFileSystemStore.getState();

  if (args.length < 2) {
    context.stderr("bash: chown: missing operand\n");
    return 1;
  }

  const ownerArg = args[0];
  const fileArgs = args.slice(1);

  const [owner, group] = ownerArg.split(":");

  for (const filePath of fileArgs) {
    const resolved = resolvePath(filePath, context.process.cwd);
    const ino = fs.pathToInode(resolved, context.process.cwd);

    if (ino === null) {
      context.stderr(`bash: chown: cannot access '${filePath}': No such file or directory\n`);
      return 1;
    }

    fs.chown(resolved, owner, group);
  }

  return 0;
};
