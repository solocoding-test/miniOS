"use client";

import { useState, useEffect, useRef } from "react";

const BIOS_MESSAGES = [
  { text: "MiniOS BIOS Version 1.0.0", delay: 100 },
  { text: "", delay: 50 },
  { text: "Copyright (c) 2024 MiniOS Project", delay: 100 },
  { text: "", delay: 50 },
  { text: "CPU: Intel(R) Core(TM) i9-12900K @ 3.20GHz", delay: 150 },
  { text: "Detecting CPU... Done.", delay: 100 },
  { text: "CPUID: GenuineIntel Family 6 Model 151", delay: 100 },
  { text: "Microcode Update: Loading... Done.", delay: 150 },
  { text: "", delay: 50 },
  { text: "Memory Test: 32768MB OK", delay: 200 },
  { text: "Testing RAM...", delay: 100 },
  { text: "  0x00000000 - 0x7FFFFFFF: OK", delay: 150 },
  { text: "  0x80000000 - 0xFFFFFFFF: OK", delay: 150 },
  { text: "", delay: 50 },
  { text: "PCI Device Listing...", delay: 100 },
  { text: "  Bus 00: Device 00 - Host Bridge", delay: 80 },
  { text: "  Bus 00: Device 01 - VGA Compatible Controller", delay: 80 },
  { text: "  Bus 00: Device 14 - USB Controller", delay: 80 },
  { text: "  Bus 00: Device 1F - SATA Controller", delay: 80 },
  { text: "  Bus 01: Device 00 - Ethernet Controller", delay: 80 },
  { text: "", delay: 50 },
  { text: "Initializing Storage...", delay: 100 },
  { text: "  Primary Master: MiniOS VDisk 1024MB", delay: 100 },
  { text: "  Secondary Master: CD/DVD-ROM", delay: 80 },
  { text: "", delay: 50 },
  { text: "Checking Boot Order...", delay: 80 },
  { text: "  1. Hard Disk", delay: 60 },
  { text: "  2. CD/DVD", delay: 60 },
  { text: "  3. Network", delay: 60 },
  { text: "", delay: 50 },
  { text: "Booting from Hard Disk...", delay: 150 },
  { text: "", delay: 50 },
  { text: "GRUB 2.06", delay: 100 },
  { text: "Loading Linux kernel...", delay: 150 },
  { text: "Loading initial ramdisk...", delay: 150 },
  { text: "", delay: 50 },
  { text: "[    0.000000] Linux version 6.1.0-minios", delay: 80 },
  { text: "[    0.000000] Command line: quiet splash", delay: 80 },
  { text: "[    0.000000] CPU: 16 cores detected", delay: 80 },
  { text: "[    0.000000] Memory: 32768MB available", delay: 80 },
  { text: "[    0.500000] Mounting root filesystem...", delay: 100 },
  { text: "[    0.600000] Starting systemd...", delay: 80 },
  { text: "[    1.200000] Started Network Manager", delay: 80 },
  { text: "[    1.500000] Started File System Check", delay: 80 },
  { text: "[    2.000000] Reached target Multi-User System", delay: 100 },
  { text: "", delay: 100 },
  { text: "Welcome to MiniOS!", delay: 150 },
];

export function BIOSScreen() {
  const [lines, setLines] = useState<string[]>([]);
  const [currentLine, setCurrentLine] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [isComplete, setIsComplete] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isComplete) return;
    if (currentLine >= BIOS_MESSAGES.length) {
      setIsComplete(true);
      return;
    }

    const message = BIOS_MESSAGES[currentLine];
    if (charIndex < message.text.length) {
      const timer = setTimeout(() => {
        setLines((prev) => {
          const newLines = [...prev];
          if (newLines.length <= currentLine) {
            newLines.push(message.text[charIndex]);
          } else {
            newLines[currentLine] = message.text.substring(0, charIndex + 1);
          }
          return newLines;
        });
        setCharIndex((prev) => prev + 1);
      }, 15);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        setCurrentLine((prev) => prev + 1);
        setCharIndex(0);
      }, message.delay);
      return () => clearTimeout(timer);
    }
  }, [currentLine, charIndex, isComplete]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [lines]);

  const getCurrentCursorLine = () => {
    if (isComplete) return -1;
    return currentLine;
  };

  return (
    <div
      className="w-full h-full bg-black text-green-400 font-mono text-sm p-4 overflow-hidden"
      style={{ fontFamily: "monospace", fontSize: "14px" }}
    >
      <div
        ref={containerRef}
        className="h-full overflow-y-auto pb-8"
      >
        {lines.map((line, index) => (
          <div
            key={index}
            className="whitespace-pre"
          >
            {line}
            {getCurrentCursorLine() === index && (
              <span className="inline-block w-2 h-4 bg-green-400 animate-pulse ml-px" />
            )}
          </div>
        ))}
        
        {!isComplete && (
          <div className="whitespace-pre">
            <span className="inline-block w-2 h-4 bg-green-400 animate-pulse ml-px" />
          </div>
        )}
      </div>
      
      <div className="absolute bottom-4 right-4">
        <div className="flex items-center gap-2 text-gray-600 text-xs">
          <div className="w-3 h-3 bg-green-600 animate-pulse rounded-sm" />
          <span>Booting...</span>
        </div>
      </div>
    </div>
  );
}
