const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

function createWindow() {
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false, // For prototype simplicity; use preload in prod
        },
    });

    // In dev, load vite server. In prod, load index.html
    // For this prototype, we assume dev mode mostly
    win.loadURL('http://localhost:5173');

    // win.loadFile(path.join(__dirname, '../renderer/index.html'));
}

// app.whenReady moved to bottom to consolidate initialization

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// IPC Handlers
const { makeRequest } = require('../lib/UniversalClient');
const fs = require('fs').promises;

ipcMain.handle('llm:request', async (event, config, context) => {
    console.log('LLM Request received:', config);
    try {
        const result = await makeRequest(config, context);
        return result;
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle('fs:listFiles', async (event, dirPath) => {
    try {
        const files = await fs.readdir(dirPath || process.cwd());
        return { success: true, files };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:getWorkingDir', async () => {
    return { success: true, path: process.cwd() };
});

ipcMain.handle('fs:getAbsolutePath', async (event, filePath) => {
    const absolutePath = require('path').resolve(filePath);
    return { success: true, path: absolutePath };
});

ipcMain.handle('fs:readFile', async (event, filePath) => {
    try {
        const content = await fs.readFile(filePath, 'utf-8');
        return { success: true, content };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:writeFile', async (event, filePath, content) => {
    try {
        await fs.writeFile(filePath, content, 'utf-8');
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:deleteFile', async (event, filePath) => {
    try {
        await fs.unlink(filePath);
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:renameFile', async (event, oldPath, newPath) => {
    try {
        await fs.rename(oldPath, newPath);
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:duplicateFile', async (event, filePath) => {
    try {
        const content = await fs.readFile(filePath, 'utf-8');
        const ext = filePath.match(/\.[^.]+$/)?.[0] || '';
        const baseName = filePath.replace(ext, '');
        const newPath = `${baseName}_copy${ext}`;
        await fs.writeFile(newPath, content, 'utf-8');
        return { success: true };
    } catch (e) {
        return { success: false, error: e.message };
    }
});

ipcMain.handle('fs:revealInFinder', async (event, filePath) => {
    const { shell } = require('electron');
    shell.showItemInFolder(require('path').resolve(filePath));
    return { success: true };
});

const { spawn } = require('child_process');

// Terminal Manager for persistent shell sessions
class TerminalManager {
    constructor() {
        this.shellProcess = null;
    }

    createTerminal(mainWindow) {
        if (this.shellProcess) {
            this.shellProcess.kill();
        }

        const shell = process.env.SHELL || '/bin/bash';
        console.log(`Spawning terminal: ${shell} in ${process.cwd()}`);

        try {
            // Use spawn to create a persistent shell
            this.shellProcess = spawn(shell, ['-i'], { // Add -i for interactive mode
                cwd: process.cwd(),
                env: process.env,
                stdio: ['pipe', 'pipe', 'pipe']
            });
        } catch (err) {
            console.error('Failed to spawn terminal:', err);
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('term:data', `\r\n[Failed to spawn terminal: ${err.message}]\r\n`);
            }
            return;
        }

        this.shellProcess.stdout.on('data', (data) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('term:data', data.toString());
            }
        });

        this.shellProcess.stderr.on('data', (data) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('term:data', data.toString());
            }
        });

        this.shellProcess.on('error', (err) => {
            console.error('Terminal process error:', err);
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('term:data', `\r\n[Terminal Error: ${err.message}]\r\n`);
            }
        });

        this.shellProcess.on('exit', (code, signal) => {
            console.log(`Terminal process exited with code ${code} and signal ${signal}`);
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('term:data', `\r\n[Process exited with code ${code} signal ${signal}]\r\n`);
            }
        });
    }

    write(data) {
        if (this.shellProcess) {
            this.shellProcess.stdin.write(data);
        }
    }
}

const terminalManager = new TerminalManager();

ipcMain.handle('term:create', (event) => {
    console.log('IPC: term:create called');
    const win = BrowserWindow.fromWebContents(event.sender);
    terminalManager.createTerminal(win);
    return { success: true };
});

ipcMain.handle('term:input', (event, data) => {
    terminalManager.write(data);
});

ipcMain.handle('term:resize', (event, { cols, rows }) => {
    // spawn doesn't support resizing PTYs natively without node-pty
    // We can ignore this for now in the prototype
});

// File Watcher - Auto-refresh file list when files change
let fileWatcher = null;

function setupFileWatcher(mainWindow) {
    const watchPath = process.cwd();

    // Debounce to avoid excessive updates
    let refreshTimeout = null;

    try {
        fileWatcher = require('fs').watch(watchPath, { recursive: false }, (eventType, filename) => {
            if (refreshTimeout) clearTimeout(refreshTimeout);

            refreshTimeout = setTimeout(() => {
                // Send event to renderer to refresh file list
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('files:changed');
                }
            }, 300); // 300ms debounce
        });

        console.log('File watcher started for:', watchPath);
    } catch (error) {
        console.error('Failed to setup file watcher:', error);
    }
}

// Call setupFileWatcher when window is created
// Call setupFileWatcher when window is created
app.whenReady().then(() => {
    console.log('App is ready, creating window...');
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });

    // Setup file watcher after window is created
    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (mainWindow) {
        setupFileWatcher(mainWindow);
    }
});

// Clean up watcher on app quit
app.on('before-quit', () => {
    if (fileWatcher) {
        fileWatcher.close();
    }
});
