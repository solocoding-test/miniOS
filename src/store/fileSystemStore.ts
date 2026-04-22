import { create } from "zustand";
import type {
  FileSystemState,
  Inode,
  Directory,
  DirectoryEntry,
  FileType,
} from "@/lib/types";
import {
  DEFAULT_BLOCK_SIZE,
  TOTAL_BLOCKS,
  ROOT_INO,
  DEFAULT_PERMISSIONS,
  DEFAULT_DIR_PERMISSIONS,
  DEFAULT_UID,
  DEFAULT_GID,
} from "@/lib/constants";
import { openDB } from "idb";

const DB_NAME = "MiniOSFileSystem";
const DB_VERSION = 1;

interface FileSystemStore extends FileSystemState {
  isInitialized: boolean;
  isLoading: boolean;
  locks: Map<string, Promise<void>>;
  currentLockOwner: Map<string, string>;

  init: () => Promise<void>;
  reinitFileSystem: () => Promise<void>;
  saveToDB: () => Promise<void>;
  loadFromDB: () => Promise<boolean>;
  allocateInode: (type: FileType, options?: Partial<{ size: number; owner: string; group: string; permissions: number }>) => Inode;
  freeInode: (ino: number) => void;
  allocateBlock: () => number;
  freeBlock: (blockNum: number) => void;
  readBlock: (blockNum: number) => string;
  writeBlock: (blockNum: number, data: string) => void;
  getInode: (ino: number) => Inode | undefined;
  updateInode: (ino: number, updates: Partial<Inode>) => void;
  pathToInode: (path: string, cwd?: string) => number | null;
  inodeToPath: (ino: number) => string | null;
  readDirectory: (ino: number) => Directory | null;
  writeDirectory: (ino: number, directory: Directory) => void;
  lookupDirectory: (dirIno: number, name: string) => number | null;
  addDirectoryEntry: (dirIno: number, name: string, ino: number) => boolean;
  removeDirectoryEntry: (dirIno: number, name: string) => boolean;
  readFile: (ino: number) => string;
  writeFile: (ino: number, content: string, append?: boolean) => void;
  createFile: (parentPath: string, name: string, type?: FileType, options?: Partial<{ content: string; permissions: number; owner: string; group: string }>) => number | null;
  deleteFile: (path: string) => boolean;
  createDirectory: (parentPath: string, name: string, options?: Partial<{ permissions: number; owner: string; group: string }>) => number | null;
  createSymlink: (parentPath: string, name: string, target: string) => number | null;
  link: (existingPath: string, newPath: string) => boolean;
  unlink: (path: string) => boolean;
  chmod: (path: string, mode: number) => boolean;
  chown: (path: string, owner: string, group?: string) => boolean;
  stat: (path: string) => Inode | null;
  listDirectory: (path: string) => Array<{ name: string; inode: Inode }> | null;
  acquireLock: (path: string, owner: string) => Promise<boolean>;
  releaseLock: (path: string, owner: string) => void;
}

const serializeMap = <K, V>(map: Map<K, V>): Array<[K, V]> => Array.from(map.entries());
const deserializeMap = <K, V>(entries: Array<[K, V]>): Map<K, V> => new Map(entries);

export const useFileSystemStore = create<FileSystemStore>((set, get) => ({
  superblock: {
    totalBlocks: TOTAL_BLOCKS,
    freeBlocks: TOTAL_BLOCKS,
    totalInodes: 1024,
    freeInodes: 1024,
    blockSize: DEFAULT_BLOCK_SIZE,
  },
  inodeTable: new Map(),
  blocks: new Map(),
  freeBlockBitmap: new Set(),
  nextIno: ROOT_INO,
  rootIno: ROOT_INO,
  isInitialized: false,
  isLoading: false,
  locks: new Map(),
  currentLockOwner: new Map(),

  init: async () => {
    set({ isLoading: true });

    const loaded = await get().loadFromDB();
    
    if (!loaded) {
      const freeBlockBitmap = new Set<number>();
      for (let i = 0; i < TOTAL_BLOCKS; i++) {
        freeBlockBitmap.add(i);
      }

      const rootInode: Inode = {
        ino: ROOT_INO,
        type: "directory",
        size: 0,
        owner: DEFAULT_UID,
        group: DEFAULT_GID,
        permissions: DEFAULT_DIR_PERMISSIONS,
        ctime: Date.now(),
        mtime: Date.now(),
        atime: Date.now(),
        links: 2,
        blocks: [],
      };

      const rootDir: Directory = {
        entries: [
          { name: ".", ino: ROOT_INO },
          { name: "..", ino: ROOT_INO },
        ],
      };

      const inodeTable = new Map<number, Inode>([[ROOT_INO, rootInode]]);
      const blocks = new Map<number, string>();
      
      set({
        superblock: {
          totalBlocks: TOTAL_BLOCKS,
          freeBlocks: TOTAL_BLOCKS,
          totalInodes: 1024,
          freeInodes: 1023,
          blockSize: DEFAULT_BLOCK_SIZE,
        },
        inodeTable,
        blocks,
        freeBlockBitmap,
        nextIno: ROOT_INO + 1,
        rootIno: ROOT_INO,
        isInitialized: false,
        isLoading: true,
      });

      const rootBlock = get().allocateBlock();
      blocks.set(rootBlock, JSON.stringify(rootDir));
      inodeTable.get(ROOT_INO)!.blocks = [rootBlock];
      inodeTable.get(ROOT_INO)!.size = JSON.stringify(rootDir).length;

      const { createDirectory, createFile } = get();
      
      createDirectory("/", "bin");
      createDirectory("/", "usr");
      createDirectory("/", "root");
      createDirectory("/", "etc");
      createDirectory("/", "tmp");
      createDirectory("/", "home");
      createDirectory("/home", "root");
      createDirectory("/usr", "bin");

      const etcPasswd = `root:x:0:0:root:/root:/bin/bash
user:x:1000:1000:User:/home/user:/bin/bash`;
      createFile("/etc", "passwd", "file", { content: etcPasswd });

      const etcGroup = `root:x:0:
user:x:1000:`;
      createFile("/etc", "group", "file", { content: etcGroup });

      const profile = `export PATH="/bin:/usr/bin"
export HOME="/root"
export PS1="\\u@\\h:\\w\\$ "`;
      createFile("/etc", "profile", "file", { content: profile });

      const bashrc = `alias ls="ls --color=auto"
alias ll="ls -la"`;
      createFile("/root", ".bashrc", "file", { content: bashrc });

      const welcome = `Welcome to MiniOS!

This is a web-based operating system simulator.
Type 'help' to see available commands.
Enjoy your stay!`;
      createFile("/", "README.txt", "file", { content: welcome });

      set({
        isInitialized: true,
        isLoading: false,
      });

      await get().saveToDB();
    } else {
      const { freeBlockBitmap, pathToInode } = get();
      
      if (freeBlockBitmap.size === 0) {
        console.warn("Loaded filesystem has no free blocks - reinitializing...");
        await get().reinitFileSystem();
      } else {
        const homeRootIno = pathToInode("/home/root");
        if (homeRootIno === null) {
          console.warn("/home/root directory missing - recreating...");
          const { createDirectory } = get();
          createDirectory("/home", "root");
          await get().saveToDB();
        }
        set({ isInitialized: true, isLoading: false });
      }
    }
  },

  saveToDB: async () => {
    const state = get();
    try {
      const db = await openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("filesystem")) {
            db.createObjectStore("filesystem");
          }
        },
      });

      const data = {
        superblock: state.superblock,
        inodeTable: serializeMap(state.inodeTable),
        blocks: serializeMap(state.blocks),
        freeBlockBitmap: Array.from(state.freeBlockBitmap),
        nextIno: state.nextIno,
        rootIno: state.rootIno,
        savedAt: Date.now(),
      };

      await db.put("filesystem", data, "state");
      db.close();
    } catch (e) {
      console.error("Failed to save filesystem to IndexedDB:", e);
    }
  },

  loadFromDB: async () => {
    try {
      const db = await openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("filesystem")) {
            db.createObjectStore("filesystem");
          }
        },
      });

      const data = await db.get("filesystem", "state");
      db.close();

      if (!data) return false;

      set({
        superblock: data.superblock,
        inodeTable: deserializeMap(data.inodeTable),
        blocks: deserializeMap(data.blocks),
        freeBlockBitmap: new Set(data.freeBlockBitmap),
        nextIno: data.nextIno,
        rootIno: data.rootIno,
      });

      return true;
    } catch (e) {
      console.error("Failed to load filesystem from IndexedDB:", e);
      return false;
    }
  },

  reinitFileSystem: async () => {
    set({
      isLoading: true,
      isInitialized: false,
    });

    try {
      const db = await openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("filesystem")) {
            db.createObjectStore("filesystem");
          }
        },
      });

      await db.delete("filesystem", "state");
      db.close();
      
      console.log("Cleared existing filesystem from IndexedDB");
    } catch (e) {
      console.error("Failed to clear IndexedDB:", e);
    }

    const freeBlockBitmap = new Set<number>();
    for (let i = 0; i < TOTAL_BLOCKS; i++) {
      freeBlockBitmap.add(i);
    }

    const rootInode: Inode = {
      ino: ROOT_INO,
      type: "directory",
      size: 0,
      owner: DEFAULT_UID,
      group: DEFAULT_GID,
      permissions: DEFAULT_DIR_PERMISSIONS,
      ctime: Date.now(),
      mtime: Date.now(),
      atime: Date.now(),
      links: 2,
      blocks: [],
    };

    const rootDir: Directory = {
      entries: [
        { name: ".", ino: ROOT_INO },
        { name: "..", ino: ROOT_INO },
      ],
    };

    const inodeTable = new Map<number, Inode>([[ROOT_INO, rootInode]]);
    const blocks = new Map<number, string>();
    
    set({
      superblock: {
        totalBlocks: TOTAL_BLOCKS,
        freeBlocks: TOTAL_BLOCKS,
        totalInodes: 1024,
        freeInodes: 1023,
        blockSize: DEFAULT_BLOCK_SIZE,
      },
      inodeTable,
      blocks,
      freeBlockBitmap,
      nextIno: ROOT_INO + 1,
      rootIno: ROOT_INO,
      isInitialized: false,
      isLoading: true,
    });

    const rootBlock = get().allocateBlock();
    blocks.set(rootBlock, JSON.stringify(rootDir));
    inodeTable.get(ROOT_INO)!.blocks = [rootBlock];
    inodeTable.get(ROOT_INO)!.size = JSON.stringify(rootDir).length;

    const { createDirectory, createFile } = get();
    
    createDirectory("/", "bin");
    createDirectory("/", "usr");
    createDirectory("/", "root");
    createDirectory("/", "etc");
    createDirectory("/", "tmp");
    createDirectory("/", "home");
    createDirectory("/home", "root");
    createDirectory("/usr", "bin");

    const etcPasswd = `root:x:0:0:root:/root:/bin/bash
user:x:1000:1000:User:/home/user:/bin/bash`;
    createFile("/etc", "passwd", "file", { content: etcPasswd });

    const etcGroup = `root:x:0:
user:x:1000:`;
    createFile("/etc", "group", "file", { content: etcGroup });

    const profile = `export PATH="/bin:/usr/bin"
export HOME="/root"
export PS1="\\u@\\h:\\w\\$ "`;
    createFile("/etc", "profile", "file", { content: profile });

    const bashrc = `alias ls="ls --color=auto"
alias ll="ls -la"`;
    createFile("/root", ".bashrc", "file", { content: bashrc });

    const welcome = `Welcome to MiniOS!

This is a web-based operating system simulator.
Type 'help' to see available commands.
Enjoy your stay!`;
    createFile("/", "README.txt", "file", { content: welcome });

    set({
      isInitialized: true,
      isLoading: false,
    });

    await get().saveToDB();
  },

  allocateInode: (type, options = {}) => {
    const { nextIno, superblock } = get();
    
    const inode: Inode = {
      ino: nextIno,
      type,
      size: options.size || 0,
      owner: options.owner || DEFAULT_UID,
      group: options.group || DEFAULT_GID,
      permissions: type === "directory" 
        ? (options.permissions ?? DEFAULT_DIR_PERMISSIONS)
        : (options.permissions ?? DEFAULT_PERMISSIONS),
      ctime: Date.now(),
      mtime: Date.now(),
      atime: Date.now(),
      links: 1,
      blocks: [],
    };

    set((state) => ({
      inodeTable: new Map(state.inodeTable).set(nextIno, inode),
      nextIno: state.nextIno + 1,
      superblock: {
        ...state.superblock,
        freeInodes: state.superblock.freeInodes - 1,
      },
    }));

    return inode;
  },

  freeInode: (ino) => {
    const inode = get().getInode(ino);
    if (!inode) return;

    for (const blockNum of inode.blocks) {
      get().freeBlock(blockNum);
    }

    set((state) => {
      const newInodeTable = new Map(state.inodeTable);
      newInodeTable.delete(ino);
      return {
        inodeTable: newInodeTable,
        superblock: {
          ...state.superblock,
          freeInodes: state.superblock.freeInodes + 1,
        },
      };
    });
  },

  allocateBlock: () => {
    const { freeBlockBitmap } = get();
    if (freeBlockBitmap.size === 0) {
      throw new Error("No free blocks available");
    }

    const blockNum = freeBlockBitmap.values().next().value;
    
    set((state) => {
      const newBitmap = new Set(state.freeBlockBitmap);
      newBitmap.delete(blockNum);
      return {
        freeBlockBitmap: newBitmap,
        superblock: {
          ...state.superblock,
          freeBlocks: state.superblock.freeBlocks - 1,
        },
      };
    });

    return blockNum;
  },

  freeBlock: (blockNum) => {
    set((state) => {
      const newBitmap = new Set(state.freeBlockBitmap);
      newBitmap.add(blockNum);
      const newBlocks = new Map(state.blocks);
      newBlocks.delete(blockNum);
      return {
        freeBlockBitmap: newBitmap,
        blocks: newBlocks,
        superblock: {
          ...state.superblock,
          freeBlocks: state.superblock.freeBlocks + 1,
        },
      };
    });
  },

  readBlock: (blockNum) => get().blocks.get(blockNum) || "",

  writeBlock: (blockNum, data) => {
    set((state) => {
      const newBlocks = new Map(state.blocks);
      newBlocks.set(blockNum, data);
      return { blocks: newBlocks };
    });
  },

  getInode: (ino) => get().inodeTable.get(ino),

  updateInode: (ino, updates) => {
    set((state) => {
      const newInodeTable = new Map(state.inodeTable);
      const inode = newInodeTable.get(ino);
      if (inode) {
        Object.assign(inode, updates);
        inode.mtime = Date.now();
      }
      return { inodeTable: newInodeTable };
    });
  },

  pathToInode: (path, cwd = "/") => {
    let currentPath = path;
    if (!currentPath.startsWith("/")) {
      currentPath = cwd.endsWith("/") ? cwd + currentPath : cwd + "/" + currentPath;
    }

    const parts = currentPath.split("/").filter((p) => p !== "");
    let currentIno = ROOT_INO;

    for (const part of parts) {
      if (part === ".") continue;
      if (part === "..") {
        const parentDir = get().readDirectory(currentIno);
        if (!parentDir) return null;
        const parentEntry = parentDir.entries.find((e) => e.name === "..");
        if (!parentEntry) return null;
        currentIno = parentEntry.ino;
        continue;
      }

      const entryIno = get().lookupDirectory(currentIno, part);
      if (entryIno === null) return null;

      const entryInode = get().getInode(entryIno);
      if (!entryInode) return null;

      if (entryInode.type === "symlink") {
        const target = entryInode.symlinkTarget;
        if (!target) return null;
        const resolvedIno = get().pathToInode(target, currentPath.substring(0, currentPath.lastIndexOf("/") + 1));
        if (resolvedIno === null) return null;
        currentIno = resolvedIno;
      } else {
        currentIno = entryIno;
      }
    }

    return currentIno;
  },

  inodeToPath: (targetIno) => {
    const { getInode, readDirectory } = get();
    
    const findPath = (currentIno: number, visited: Set<number> = new Set()): string | null => {
      if (currentIno === targetIno) return "/";
      if (visited.has(currentIno)) return null;
      
      visited.add(currentIno);
      const dir = readDirectory(currentIno);
      if (!dir) return null;

      for (const entry of dir.entries) {
        if (entry.name === "." || entry.name === "..") continue;
        
        const inode = getInode(entry.ino);
        if (!inode) continue;

        if (entry.ino === targetIno) {
          const parentPath = inodeToPath(currentIno);
          if (!parentPath) return null;
          return parentPath === "/" ? `/${entry.name}` : `${parentPath}/${entry.name}`;
        }

        if (inode.type === "directory") {
          const found = findPath(entry.ino, new Set(visited));
          if (found) return found;
        }
      }

      return null;
    };

    return findPath(ROOT_INO);
  },

  readDirectory: (ino) => {
    const inode = get().getInode(ino);
    if (!inode || inode.type !== "directory") return null;

    let data = "";
    for (const blockNum of inode.blocks) {
      data += get().readBlock(blockNum);
    }

    try {
      return JSON.parse(data) as Directory;
    } catch {
      return null;
    }
  },

  writeDirectory: (ino, directory) => {
    const data = JSON.stringify(directory);
    const { getInode, updateInode, blocks, superblock, freeBlockBitmap } = get();
    const inode = getInode(ino);
    if (!inode) return;

    for (const blockNum of inode.blocks) {
      get().freeBlock(blockNum);
    }

    const blockSize = superblock.blockSize;
    const numBlocks = Math.ceil(data.length / blockSize);
    const newBlocks: number[] = [];

    for (let i = 0; i < numBlocks; i++) {
      const blockNum = get().allocateBlock();
      const chunk = data.substring(i * blockSize, (i + 1) * blockSize);
      get().writeBlock(blockNum, chunk);
      newBlocks.push(blockNum);
    }

    updateInode(ino, {
      blocks: newBlocks,
      size: data.length,
    });
  },

  lookupDirectory: (dirIno, name) => {
    const dir = get().readDirectory(dirIno);
    if (!dir) return null;

    const entry = dir.entries.find((e) => e.name === name);
    return entry ? entry.ino : null;
  },

  addDirectoryEntry: (dirIno, name, ino) => {
    const dir = get().readDirectory(dirIno);
    if (!dir) return false;

    if (dir.entries.some((e) => e.name === name)) {
      return false;
    }

    dir.entries.push({ name, ino });
    get().writeDirectory(dirIno, dir);

    const inode = get().getInode(ino);
    if (inode) {
      get().updateInode(ino, { links: inode.links + 1 });
    }

    return true;
  },

  removeDirectoryEntry: (dirIno, name) => {
    const dir = get().readDirectory(dirIno);
    if (!dir) return false;

    const index = dir.entries.findIndex((e) => e.name === name);
    if (index === -1) return false;

    const entry = dir.entries[index];
    dir.entries.splice(index, 1);
    get().writeDirectory(dirIno, dir);

    const inode = get().getInode(entry.ino);
    if (inode) {
      const newLinks = inode.links - 1;
      if (newLinks <= 0) {
        get().freeInode(entry.ino);
      } else {
        get().updateInode(entry.ino, { links: newLinks });
      }
    }

    return true;
  },

  readFile: (ino) => {
    const inode = get().getInode(ino);
    if (!inode || inode.type === "directory") return "";

    let content = "";
    for (const blockNum of inode.blocks) {
      content += get().readBlock(blockNum);
    }

    get().updateInode(ino, { atime: Date.now() });
    return content.substring(0, inode.size);
  },

  writeFile: (ino, content, append = false) => {
    const { getInode, updateInode, superblock } = get();
    const inode = getInode(ino);
    if (!inode || inode.type === "directory") return;

    let finalContent = content;
    if (append) {
      finalContent = get().readFile(ino) + content;
    }

    for (const blockNum of inode.blocks) {
      get().freeBlock(blockNum);
    }

    const blockSize = superblock.blockSize;
    const numBlocks = Math.ceil(finalContent.length / blockSize);
    const newBlocks: number[] = [];

    for (let i = 0; i < numBlocks; i++) {
      const blockNum = get().allocateBlock();
      const chunk = finalContent.substring(i * blockSize, (i + 1) * blockSize);
      get().writeBlock(blockNum, chunk);
      newBlocks.push(blockNum);
    }

    updateInode(ino, {
      blocks: newBlocks,
      size: finalContent.length,
    });
  },

  createFile: (parentPath, name, type = "file", options = {}) => {
    const parentIno = get().pathToInode(parentPath);
    if (parentIno === null) return null;

    const parentInode = get().getInode(parentIno);
    if (!parentInode || parentInode.type !== "directory") return null;

    if (get().lookupDirectory(parentIno, name) !== null) {
      return null;
    }

    const inode = get().allocateInode(type, {
      permissions: options.permissions,
      owner: options.owner,
      group: options.group,
    });

    if (type === "symlink" && options.content) {
      get().updateInode(inode.ino, { symlinkTarget: options.content });
    } else if (options.content) {
      get().writeFile(inode.ino, options.content);
    } else if (type === "directory") {
      const dir: Directory = {
        entries: [
          { name: ".", ino: inode.ino },
          { name: "..", ino: parentIno },
        ],
      };
      get().writeDirectory(inode.ino, dir);
    }

    if (get().addDirectoryEntry(parentIno, name, inode.ino)) {
      return inode.ino;
    } else {
      get().freeInode(inode.ino);
      return null;
    }
  },

  deleteFile: (path) => get().unlink(path),

  createDirectory: (parentPath, name, options = {}) => 
    get().createFile(parentPath, name, "directory", options),

  createSymlink: (parentPath, name, target) =>
    get().createFile(parentPath, name, "symlink", { content: target }),

  link: (existingPath, newPath) => {
    const existingIno = get().pathToInode(existingPath);
    if (existingIno === null) return false;

    const existingInode = get().getInode(existingIno);
    if (!existingInode || existingInode.type === "directory") return false;

    const newDir = newPath.substring(0, newPath.lastIndexOf("/")) || "/";
    const newName = newPath.substring(newPath.lastIndexOf("/") + 1);

    const newDirIno = get().pathToInode(newDir);
    if (newDirIno === null) return false;

    if (get().lookupDirectory(newDirIno, newName) !== null) return false;

    return get().addDirectoryEntry(newDirIno, newName, existingIno);
  },

  unlink: (path) => {
    const parentPath = path.substring(0, path.lastIndexOf("/")) || "/";
    const name = path.substring(path.lastIndexOf("/") + 1);

    const parentIno = get().pathToInode(parentPath);
    if (parentIno === null) return false;

    const entryIno = get().lookupDirectory(parentIno, name);
    if (entryIno === null) return false;

    const inode = get().getInode(entryIno);
    if (!inode) return false;

    if (inode.type === "directory") {
      const dir = get().readDirectory(entryIno);
      if (dir && dir.entries.length > 2) return false;
    }

    return get().removeDirectoryEntry(parentIno, name);
  },

  chmod: (path, mode) => {
    const ino = get().pathToInode(path);
    if (ino === null) return false;
    get().updateInode(ino, { permissions: mode & 0o777 });
    return true;
  },

  chown: (path, owner, group) => {
    const ino = get().pathToInode(path);
    if (ino === null) return false;
    const updates: Partial<Inode> = { owner };
    if (group !== undefined) updates.group = group;
    get().updateInode(ino, updates);
    return true;
  },

  stat: (path) => {
    const ino = get().pathToInode(path);
    if (ino === null) return null;
    const inode = get().getInode(ino);
    return inode || null;
  },

  listDirectory: (path) => {
    const ino = get().pathToInode(path);
    if (ino === null) return null;

    const dir = get().readDirectory(ino);
    if (!dir) return null;

    const result: Array<{ name: string; inode: Inode }> = [];
    for (const entry of dir.entries) {
      const inode = get().getInode(entry.ino);
      if (inode) {
        result.push({ name: entry.name, inode });
      }
    }

    return result;
  },

  acquireLock: async (path, owner) => {
    const { locks, currentLockOwner } = get();
    
    const currentOwner = currentLockOwner.get(path);
    if (currentOwner === owner) return true;

    const existingLock = locks.get(path);
    if (existingLock) {
      await existingLock;
    }

    let resolveLock: (() => void) | null = null;
    const lock = new Promise<void>((resolve) => {
      resolveLock = resolve;
    });

    set((state) => ({
      locks: new Map(state.locks).set(path, lock),
      currentLockOwner: new Map(state.currentLockOwner).set(path, owner),
    }));

    return true;
  },

  releaseLock: (path, owner) => {
    const { locks, currentLockOwner } = get();
    
    if (currentLockOwner.get(path) !== owner) return;

    const lock = locks.get(path);
    if (lock) {
      set((state) => {
        const newLocks = new Map(state.locks);
        const newOwners = new Map(state.currentLockOwner);
        newLocks.delete(path);
        newOwners.delete(path);
        return { locks: newLocks, currentLockOwner: newOwners };
      });
    }
  },
}));
