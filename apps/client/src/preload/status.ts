import { contextBridge, ipcRenderer } from "electron";
import type { DeviceStatus } from "../main/deviceStatus";

ipcRenderer.on("device:camera", (_event, width: number) => {
  const root = document.documentElement;
  root.toggleAttribute("data-camera", width > 0);
  root.style.setProperty("--compact-width", (width || 144) + "px");
});

const bridge = {
  // Mac은 노치 아래에 고정하고, 그 밖(Windows)에서만 끌어 옮긴다.
  movable: process.platform !== "darwin",
  drag: (phase: "start" | "move" | "end") => ipcRenderer.send("device:drag", phase),
  toggle: () => ipcRenderer.send("device:toggle"),
  menu: () => ipcRenderer.send("device:menu"),
  compact: (revision: number) => ipcRenderer.send("device:compact", revision),
  onStatus(listener: (status: DeviceStatus, expanded: boolean, revision: number) => void) {
    ipcRenderer.on("device:status", (_event, status: DeviceStatus, expanded: boolean, revision: number) =>
      listener(status, expanded, revision),
    );
  },
};
contextBridge.exposeInMainWorld("deviceWidget", bridge);
export type StatusBridge = typeof bridge;
