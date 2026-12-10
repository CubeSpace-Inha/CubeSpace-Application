import { createRoot } from "react-dom/client";
import type { StatusBridge } from "../../preload/status";
import { StatusWidget } from "./StatusWidget";
import "../styles/fonts.css";
import "../styles/tokens.css";
import "../styles/parts.css";
import "./status.css";

declare global {
  interface Window {
    deviceWidget: StatusBridge;
  }
}
const root = createRoot(document.getElementById("root")!);
window.deviceWidget.onStatus((status, expanded, revision) => {
  root.render(
    <StatusWidget
      status={status}
      expanded={expanded}
      revision={revision}
      compact={window.deviceWidget.compact}
      toggle={window.deviceWidget.toggle}
      menu={window.deviceWidget.menu}
      drag={window.deviceWidget.movable ? window.deviceWidget.drag : undefined}
    />,
  );
});
