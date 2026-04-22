"use client";

import { useState, useEffect } from "react";
import { useSettingsStore } from "@/store/settingsStore";
import { DEFAULT_SETTINGS } from "@/lib/constants";

interface SettingsAppProps {
  windowId: string;
}

type SettingsCategory = "appearance" | "desktop" | "terminal" | "shell" | "about";

const PRESET_COLORS = [
  { name: "Dark Gray", value: "#1a1a2e" },
  { name: "Deep Blue", value: "#16213e" },
  { name: "Ocean", value: "#0f3460" },
  { name: "Midnight", value: "#191919" },
  { name: "Carbon", value: "#2d3436" },
  { name: "Ebony", value: "#2c2c54" },
  { name: "Slate", value: "#474787" },
  { name: "Indigo", value: "#30336b" },
];

const GRADIENT_PRESETS = [
  { name: "Sunset", start: "#ff6b6b", end: "#4ecdc4", angle: 135 },
  { name: "Ocean Breeze", start: "#667eea", end: "#764ba2", angle: 135 },
  { name: "Royal", start: "#4facfe", end: "#00f2fe", angle: 135 },
  { name: "Forest", start: "#43e97b", end: "#38f9d7", angle: 135 },
  { name: "Dusk", start: "#fa709a", end: "#fee140", angle: 135 },
  { name: "Cool", start: "#a8edea", end: "#fed6e3", angle: 135 },
];

const FONT_SIZE_OPTIONS = [
  { label: "Small", value: 12 },
  { label: "Medium", value: 14 },
  { label: "Large", value: 16 },
  { label: "Extra Large", value: 18 },
  { label: "Huge", value: 20 },
];

export default function SettingsApp({ windowId }: SettingsAppProps) {
  const { settings, updateSettings, resetSettings } = useSettingsStore();
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>("appearance");
  const [localSettings, setLocalSettings] = useState(settings);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  const handleUpdate = <K extends keyof typeof settings>(
    key: K,
    value: (typeof settings)[K]
  ) => {
    setLocalSettings((prev) => ({ ...prev, [key]: value }));
    updateSettings({ [key]: value });
  };

  const handleWallpaperTypeChange = (type: "solid" | "gradient") => {
    const newWallpaper =
      type === "gradient"
        ? {
            type: "gradient" as const,
            gradient: {
              start: "#667eea",
              end: "#764ba2",
              angle: 135,
            },
          }
        : {
            type: "solid" as const,
            color: "#1a1a2e",
          };
    handleUpdate("wallpaper", newWallpaper);
  };

  const categories: { id: SettingsCategory; name: string; icon: string }[] = [
    { id: "appearance", name: "Appearance", icon: "🎨" },
    { id: "desktop", name: "Desktop", icon: "🖥️" },
    { id: "terminal", name: "Terminal", icon: "💻" },
    { id: "shell", name: "Shell", icon: "⌨️" },
    { id: "about", name: "About", icon: "ℹ️" },
  ];

  const renderCategoryContent = () => {
    switch (activeCategory) {
      case "appearance":
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium mb-3">Theme</h3>
              <div className="p-4 bg-gray-800 rounded-lg">
                <div className="text-sm text-gray-400 mb-3">System theme</div>
                <div className="flex items-center gap-2 text-gray-300">
                  <span className="text-2xl">🌙</span>
                  <span>Dark Mode</span>
                  <span className="text-xs text-gray-500 ml-2">(only theme available)</span>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-medium mb-3">Accent Color</h3>
              <div className="flex flex-wrap gap-2">
                {["#3b82f6", "#8b5cf6", "#ec4899", "#ef4444", "#f59e0b", "#10b981", "#06b6d4"].map(
                  (color) => (
                    <button
                      key={color}
                      className={`w-10 h-10 rounded-lg transition-transform hover:scale-110 ${
                        localSettings.accentColor === color
                          ? "ring-2 ring-white ring-offset-2 ring-offset-gray-900"
                          : ""
                      }`}
                      style={{ backgroundColor: color }}
                      onClick={() => handleUpdate("accentColor", color)}
                    />
                  )
                )}
              </div>
            </div>
          </div>
        );

      case "desktop":
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium mb-3">Wallpaper Type</h3>
              <div className="flex gap-3">
                <button
                  className={`flex-1 p-4 rounded-lg border transition-colors ${
                    localSettings.wallpaper.type === "solid"
                      ? "border-blue-500 bg-blue-500/10"
                      : "border-gray-700 hover:border-gray-600"
                  }`}
                  onClick={() => handleWallpaperTypeChange("solid")}
                >
                  <div className="text-2xl mb-2">🟦</div>
                  <div className="font-medium">Solid Color</div>
                </button>
                <button
                  className={`flex-1 p-4 rounded-lg border transition-colors ${
                    localSettings.wallpaper.type === "gradient"
                      ? "border-blue-500 bg-blue-500/10"
                      : "border-gray-700 hover:border-gray-600"
                  }`}
                  onClick={() => handleWallpaperTypeChange("gradient")}
                >
                  <div className="text-2xl mb-2">🌈</div>
                  <div className="font-medium">Gradient</div>
                </button>
              </div>
            </div>

            {localSettings.wallpaper.type === "solid" && (
              <div>
                <h3 className="text-lg font-medium mb-3">Color Presets</h3>
                <div className="grid grid-cols-4 gap-2">
                  {PRESET_COLORS.map((preset) => (
                    <button
                      key={preset.name}
                      className={`p-3 rounded-lg border transition-all hover:scale-105 ${
                        localSettings.wallpaper.type === "solid" &&
                        localSettings.wallpaper.color === preset.value
                          ? "border-blue-500 ring-2 ring-blue-500"
                          : "border-gray-700"
                      }`}
                      onClick={() =>
                        handleUpdate("wallpaper", {
                          type: "solid",
                          color: preset.value,
                        })
                      }
                    >
                      <div
                        className="w-full h-12 rounded mb-2"
                        style={{ backgroundColor: preset.value }}
                      />
                      <div className="text-xs text-center text-gray-400">{preset.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {localSettings.wallpaper.type === "gradient" && localSettings.wallpaper.gradient && (
              <div>
                <h3 className="text-lg font-medium mb-3">Gradient Presets</h3>
                <div className="grid grid-cols-3 gap-3">
                  {GRADIENT_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      className={`p-3 rounded-lg border transition-all hover:scale-105 ${
                        localSettings.wallpaper.type === "gradient" &&
                        localSettings.wallpaper.gradient?.start === preset.start &&
                        localSettings.wallpaper.gradient?.end === preset.end
                          ? "border-blue-500 ring-2 ring-blue-500"
                          : "border-gray-700"
                      }`}
                      onClick={() =>
                        handleUpdate("wallpaper", {
                          type: "gradient",
                          gradient: {
                            start: preset.start,
                            end: preset.end,
                            angle: preset.angle,
                          },
                        })
                      }
                    >
                      <div
                        className="w-full h-16 rounded mb-2"
                        style={{
                          background: `linear-gradient(${preset.angle}deg, ${preset.start}, ${preset.end})`,
                        }}
                      />
                      <div className="text-xs text-center text-gray-400">{preset.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );

      case "terminal":
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium mb-3">Font Size</h3>
              <div className="flex flex-wrap gap-2">
                {FONT_SIZE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    className={`px-4 py-2 rounded-lg transition-colors ${
                      localSettings.terminal.fontSize === option.value
                        ? "bg-blue-600 text-white"
                        : "bg-gray-700 hover:bg-gray-600 text-gray-200"
                    }`}
                    onClick={() =>
                      handleUpdate("terminal", {
                        ...localSettings.terminal,
                        fontSize: option.value,
                      })
                    }
                  >
                    <span style={{ fontSize: option.value }}>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-lg font-medium mb-3">Preview</h3>
              <div
                className="p-4 bg-gray-900 rounded-lg font-mono"
                style={{ fontSize: localSettings.terminal.fontSize }}
              >
                <div className="text-green-400">
                  root@minios:~$ <span className="text-gray-300">echo "Hello, MiniOS!"</span>
                </div>
                <div className="text-gray-200 mt-1">Hello, MiniOS!</div>
                <div className="text-green-400 mt-2">
                  root@minios:~${" "}
                  <span className="inline-block w-2 h-4 bg-gray-400 animate-pulse align-middle" />
                </div>
              </div>
            </div>
          </div>
        );

      case "shell":
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium mb-3">Prompt Format</h3>
              <div className="space-y-2">
                <label className="text-sm text-gray-400">Shell Prompt Template</label>
                <input
                  type="text"
                  value={localSettings.shell.prompt}
                  onChange={(e) =>
                    handleUpdate("shell", {
                      ...localSettings.shell,
                      prompt: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg font-mono text-sm focus:outline-none focus:border-blue-500"
                  placeholder="\\u@\\h:\\w\\$ "
                />
                <div className="text-xs text-gray-500">
                  <p>Variables:</p>
                  <p>
                    <code className="text-blue-400">\\u</code> - Username
                  </p>
                  <p>
                    <code className="text-blue-400">\\h</code> - Hostname
                  </p>
                  <p>
                    <code className="text-blue-400">\\w</code> - Current directory
                  </p>
                  <p>
                    <code className="text-blue-400">\\$</code> - # for root, $ otherwise
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-medium mb-3">History</h3>
              <div className="flex items-center gap-4">
                <label className="text-sm text-gray-400">History Size:</label>
                <input
                  type="number"
                  value={localSettings.shell.historySize}
                  onChange={(e) =>
                    handleUpdate("shell", {
                      ...localSettings.shell,
                      historySize: parseInt(e.target.value) || 1000,
                    })
                  }
                  className="w-24 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                  min={100}
                  max={10000}
                />
              </div>
            </div>
          </div>
        );

      case "about":
        return (
          <div className="space-y-6">
            <div className="text-center">
              <div className="text-6xl mb-4">🖥️</div>
              <h2 className="text-2xl font-bold mb-1">MiniOS</h2>
              <p className="text-gray-400">Version 1.0.0</p>
            </div>

            <div className="p-4 bg-gray-800 rounded-lg space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-400">OS Name</span>
                <span className="font-medium">MiniOS</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Version</span>
                <span className="font-medium">1.0.0</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Architecture</span>
                <span className="font-medium">WebAssembly / JavaScript</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Kernel</span>
                <span className="font-medium">miniOS Kernel 1.0</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Desktop</span>
                <span className="font-medium">MiniOS DE</span>
              </div>
            </div>

            <div className="p-4 bg-gray-800 rounded-lg">
              <h3 className="font-medium mb-2">Description</h3>
              <p className="text-sm text-gray-400 leading-relaxed">
                MiniOS is a full-featured operating system simulator running entirely in the browser.
                It includes a virtual kernel with process scheduling, a complete file system with
                Unix-like permissions, a full-featured shell with pipes and redirections, and a
                modern desktop environment.
              </p>
            </div>

            <div className="p-4 bg-gray-800 rounded-lg">
              <h3 className="font-medium mb-2">Features</h3>
              <ul className="text-sm text-gray-400 space-y-1">
                <li>✓ Virtual kernel with round-robin scheduling</li>
                <li>✓ Complete virtual file system with Unix permissions</li>
                <li>✓ IPC: pipes and signals</li>
                <li>✓ Full-featured shell with 50+ commands</li>
                <li>✓ Pipes, redirections, environment variables</li>
                <li>✓ Modern desktop environment</li>
                <li>✓ Window manager with snap support</li>
                <li>✓ File system persistence via IndexedDB</li>
              </ul>
            </div>

            <div className="flex gap-3">
              <button
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg text-sm transition-colors"
                onClick={resetSettings}
              >
                Reset to Defaults
              </button>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex h-full bg-gray-900 text-gray-200">
      <div className="w-48 bg-gray-800 border-r border-gray-700 p-3 space-y-1">
        {categories.map((cat) => (
          <button
            key={cat.id}
            className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
              activeCategory === cat.id
                ? "bg-blue-600 text-white"
                : "hover:bg-gray-700 text-gray-300"
            }`}
            onClick={() => setActiveCategory(cat.id)}
          >
            <span>{cat.icon}</span>
            <span>{cat.name}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 p-6 overflow-y-auto">{renderCategoryContent()}</div>
    </div>
  );
}
