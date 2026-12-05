// ipcRenderer.invoke의 거절은 "Error invoking remote method '<채널>': Error: <글>"로 온다. 화면에는 core의 글만 보낸다
export const remoteMessage = (message: string) =>
  message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, "");
