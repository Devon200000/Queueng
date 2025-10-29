const { contextBridge } = require('electron');

// Expose safe APIs to the renderer process if needed
contextBridge.exposeInMainWorld('electronAPI', {
    // Add APIs here if you need to communicate between renderer and main processes
});