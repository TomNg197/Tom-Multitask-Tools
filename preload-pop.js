'use strict';
// 3.0: thanh trên cùng của cửa sổ tách ra (ui/popout.html). Chỉ gọi được các lệnh của đúng cửa sổ đó (main kiểm người gửi).
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['pop:state', 'pop:translate']);

contextBridge.exposeInMainWorld('pop', {
  call: (ch, arg) => ipcRenderer.invoke('pop:call', { ch, arg }),
  on: (ch, cb) => { if (EVENTS.has(ch)) ipcRenderer.on(ch, (e, d) => cb(d)); },
});
