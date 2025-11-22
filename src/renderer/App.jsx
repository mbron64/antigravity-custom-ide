import React, { useState, useEffect, useRef } from 'react';
import Editor, { DiffEditor, loader } from '@monaco-editor/react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';
import * as monaco from 'monaco-editor';
import ModelConfig from './components/Settings/ModelConfig';
import DiffPreview from './components/DiffPreview';
import AgentProgress from './components/Agent/AgentProgress';
import PlanViewer from './components/Agent/PlanViewer';
import StateManager from '../lib/AgentCore/StateManager';
import TaskPlanner from '../lib/AgentCore/TaskPlanner';
import Executor from '../lib/AgentCore/Executor';
import AgentGraph from '../lib/AgentCore/AgentGraph';

// Configure loader to use local monaco instance instead of CDN
loader.config({ monaco });

// Safe require for Electron renderer with nodeIntegration
const { ipcRenderer } = window.require ? window.require('electron') : { ipcRenderer: { invoke: () => Promise.resolve({ success: false, error: "Electron not found" }) } };

// Inline CodeEditParser (can't use require in Vite renderer)
const CodeEditParser = {
    parseCodeEdits: function (responseText) {
        const edits = [];

        // 1. Parse XML format: <code_edit file="..." operation="...">
        const xmlRegex = /<code_edit\s+file="([^"]+)"\s+operation="([^"]+)">([\s\S]*?)<\/code_edit>/g;
        let match;
        while ((match = xmlRegex.exec(responseText)) !== null) {
            const [, filepath, operation, content] = match;
            const newMatch = content.match(/<new_code>([\s\S]*?)<\/new_code>/);
            const newCode = newMatch ? newMatch[1].trim() : content.trim();

            edits.push({
                type: 'xml',
                filepath,
                operation,
                newCode,
                rawMatch: match[0]
            });
        }

        // 2. Parse Markdown format: ```language ... ```
        // Only if no XML edits were found, to avoid duplicates if mixed
        if (edits.length === 0) {
            const markdownRegex = /```(?:\w+)?\s*([\s\S]*?)```/g;
            let mdMatch;
            while ((mdMatch = markdownRegex.exec(responseText)) !== null) {
                const newCode = mdMatch[1].trim();
                // For Markdown, we don't have the filename in the block usually,
                // so we'll rely on the app to associate it with the current file.
                // We return a generic edit that the app can assign to currentFile.
                if (newCode) {
                    edits.push({
                        type: 'markdown',
                        filepath: null, // Will be filled by App with currentFile
                        operation: 'write',
                        newCode,
                        rawMatch: mdMatch[0]
                    });
                }
            }
        }

        return edits;
    }
};

console.log('✓ CodeEditParser initialized (inline)');

// Agent Modules are now imported directly
const agentModulesLoaded = !!(StateManager && TaskPlanner && Executor && AgentGraph);
if (agentModulesLoaded) {
    console.log('✓ Agent modules loaded (ES Imports)');
} else {
    console.warn('⚠️ Agent modules failed to load');
}

// Helper to get value from path (supports array indexing like choices[0])
const get = (obj, path) => {
    if (!path) return undefined;
    const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.');
    return parts.reduce((acc, part) => acc && acc[part], obj);
};

function App() {
    const [code, setCode] = useState("// Select a file to edit...");
    const [currentFile, setCurrentFile] = useState(null);
    const [contextMenu, setContextMenu] = useState(null);
    const [renamingFile, setRenamingFile] = useState(null);
    const [newName, setNewName] = useState('');
    const [files, setFiles] = useState([]);
    const [attachedFiles, setAttachedFiles] = useState([]);
    const [isDragOver, setIsDragOver] = useState(false);
    const [chatInput, setChatInput] = useState("");
    const [chatHistory, setChatHistory] = useState([]);
    const [showSettings, setShowSettings] = useState(false);
    const [modelConfig, setModelConfig] = useState(null);
    const [apiKey, setApiKey] = useState(""); // Store API Key separately
    const [pendingEdit, setPendingEdit] = useState(null); // For AI code edits

    // Agentic Mode State
    const [agenticMode, setAgenticMode] = useState(false);
    const [currentTask, setCurrentTask] = useState(null);
    const [executionPlan, setExecutionPlan] = useState(null);
    const [showPlanViewer, setShowPlanViewer] = useState(false);

    // Initialize agent instances
    const [stateManager] = useState(() => StateManager ? new StateManager() : null);
    const [taskPlanner] = useState(() => TaskPlanner ? new TaskPlanner(null) : null); // Will set llmRequest later
    const [executor] = useState(() => Executor && stateManager ? new Executor(stateManager, ipcRenderer) : null);
    const [agentGraph] = useState(() => AgentGraph && executor ? new AgentGraph(executor) : null);
    const [workingDir, setWorkingDir] = useState('');

    useEffect(() => {
        loadFiles();

        // Get working directory
        ipcRenderer.invoke('fs:getWorkingDir').then(result => {
            if (result.success) {
                setWorkingDir(result.path);
            }
        });

        // Listen for file system changes
        const handleFilesChanged = () => {
            console.log('Files changed, refreshing...');
            loadFiles();
        };

        ipcRenderer.on('files:changed', handleFilesChanged);

        // Cleanup listener on unmount
        return () => {
            ipcRenderer.removeListener('files:changed', handleFilesChanged);
        };
    }, []);

    const loadFiles = async () => {
        const result = await ipcRenderer.invoke('fs:listFiles');
        if (result.success) {
            setFiles(result.files);
        }
    };

    const openFile = async (filename) => {
        const result = await ipcRenderer.invoke('fs:readFile', filename);
        if (result.success) {
            setCode(result.content);
            setCurrentFile(filename);
        }
    };

    const deleteFile = async (filename) => {
        if (!confirm(`Are you sure you want to delete ${filename}?`)) {
            return;
        }

        const result = await ipcRenderer.invoke('fs:deleteFile', filename);
        if (result.success) {
            // Clear editor if deleted file is currently open
            if (currentFile === filename) {
                setCode('');
                setCurrentFile(null);
            }
            // File watcher will auto-refresh the file list
        } else {
            alert(`Failed to delete file: ${result.error}`);
        }
    };

    const renameFile = async (oldPath, newPath) => {
        const result = await ipcRenderer.invoke('fs:renameFile', oldPath, newPath);
        if (result.success) {
            if (currentFile === oldPath) {
                setCurrentFile(newPath);
            }
            setRenamingFile(null);
            setNewName('');
        } else {
            alert(`Failed to rename file: ${result.error}`);
        }
    };

    const duplicateFile = async (filename) => {
        const result = await ipcRenderer.invoke('fs:duplicateFile', filename);
        if (!result.success) {
            alert(`Failed to duplicate file: ${result.error}`);
        }
    };

    const copyPathToClipboard = (filename) => {
        navigator.clipboard.writeText(filename);
    };

    const copyAbsolutePathToClipboard = async (filename) => {
        const result = await ipcRenderer.invoke('fs:getAbsolutePath', filename);
        if (result.success) {
            navigator.clipboard.writeText(result.path);
        }
    };

    const revealInFinder = async (filename) => {
        await ipcRenderer.invoke('fs:revealInFinder', filename);
    };

    const handleFileDrop = async (e) => {
        e.preventDefault();
        setIsDragOver(false);

        const filename = e.dataTransfer.getData('filename');
        if (!filename) return;

        // Check if already attached
        if (attachedFiles.some(f => f.name === filename)) return;

        // Read file content
        const result = await ipcRenderer.invoke('fs:readFile', filename);
        if (result.success) {
            setAttachedFiles(prev => [...prev, {
                name: filename,
                content: result.content
            }]);
        }
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragOver(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragOver(false);
    };

    const removeAttachedFile = (filename) => {
        setAttachedFiles(prev => prev.filter(f => f.name !== filename));
    };

    const saveFile = async () => {
        if (!currentFile) return;
        await ipcRenderer.invoke('fs:writeFile', currentFile, code);
        alert("Saved!");
    };

    const handleSend = async () => {
        if (!chatInput.trim()) return;

        // Build user message with attached file context
        let userContent = chatInput;
        if (attachedFiles.length > 0) {
            const filesContext = attachedFiles.map(f =>
                `<file path="${f.name}">\n${f.content}\n</file>`
            ).join('\n\n');
            userContent = `${chatInput}\n\nAttached files for context:\n${filesContext}`;
        }

        const newMessage = { role: 'user', content: userContent };
        setChatHistory(prev => [...prev, newMessage]);
        const userRequest = chatInput;
        setChatInput("");
        setAttachedFiles([]); // Clear attached files after sending

        // AGENTIC MODE: Multi-step planning and execution
        if (agenticMode && taskPlanner && executor && stateManager) {
            try {
                setChatHistory(prev => [...prev, { role: 'system', content: "🤖 Analyzing request and creating plan..." }]);

                // Set up LLM request function for planner
                const llmRequestFn = async (context) => {
                    if (!modelConfig) {
                        throw new Error('Model not configured');
                    }

                    // Inject API Key into context
                    const fullContext = {
                        ...context,
                        apiKey: apiKey
                    };

                    const configToSend = {
                        url: modelConfig.url,
                        method: modelConfig.method,
                        headers: modelConfig.headers, // Send as string for Handlebars templating
                        body: modelConfig.body
                    };

                    const response = await ipcRenderer.invoke('llm:request', configToSend, fullContext);

                    if (!response.success) {
                        throw new Error(response.error);
                    }

                    const content = get(response.data, modelConfig.responsePath);
                    return content || JSON.stringify(response.data);
                };

                // Set llmRequest on planner instance
                // TaskPlanner will call LLM with this function
                taskPlanner.llmRequest = llmRequestFn;
                const plan = await taskPlanner.createPlan(userRequest);

                if (!plan) {
                    setChatHistory(prev => [...prev, { role: 'system', content: "❌ Failed to create plan" }]);
                    return;
                }

                setExecutionPlan(plan);
                setShowPlanViewer(true);
            } catch (error) {
                console.error('Planning failed:', error);
                setChatHistory(prev => [...prev, { role: 'system', content: `❌ Error: ${error.message}` }]);
            }
        } else {
            // SIMPLE MODE: Direct chat with conversation history
            if (!modelConfig) {
                setChatHistory(prev => [...prev, { role: 'system', content: 'Please configure the model in Settings first.' }]);
                return;
            }

            setChatHistory(prev => [...prev, { role: 'system', content: "Sending request..." }]);

            // Build conversation history for the LLM
            // Filter out system messages (like "Sending request...")
            const conversationHistory = chatHistory.filter(msg =>
                msg.role === 'user' || msg.role === 'assistant'
            );

            // Add the current message
            const fullHistory = [...conversationHistory, newMessage];

            // Format messages for the API
            const formattedMessages = fullHistory.map(msg => ({
                role: msg.role,
                content: msg.content
            }));

            const systemPrompt = currentFile
                ? `You are a helpful AI coding assistant with expertise in multiple programming languages.

Current context:
- File: ${currentFile}
- You can suggest code changes by providing the COMPLETE modified code in a Markdown code block (e.g. \`\`\`python ... \`\`\`).
- Guidelines:
1. Use clear and descriptive variable names
2. Add helpful comments
3. Follow language-specific best practices
4. Provide the COMPLETE modified code, not just snippets. The code you provide will be used to OVERWRITE the current file.

Current file content is provided in code_context.`
                : "You are a helpful coding assistant.";

            const context = {
                apiKey: apiKey,
                system_prompt: systemPrompt,
                messages: formattedMessages,
                user_prompt: userRequest, // userRequest is the content of the last user message
                code_context: code,
                current_file: currentFile
            };

            const configToSend = {
                url: modelConfig.url,
                method: modelConfig.method,
                headers: modelConfig.headers,
                body: modelConfig.body
            };

            try {
                const response = await ipcRenderer.invoke('llm:request', configToSend, context);

                if (response.success) {
                    console.log("Raw API Response:", response.data); // Log for debugging

                    let content = "No content found";
                    try {
                        const extracted = get(response.data, modelConfig.responsePath);
                        if (extracted === undefined || extracted === null) {
                            content = `Error: Could not extract content at path '${modelConfig.responsePath}'.\n\nRaw Response:\n${JSON.stringify(response.data, null, 2)}`;
                        } else if (typeof extracted !== 'string') {
                            content = JSON.stringify(extracted, null, 2);
                        } else {
                            content = extracted;
                        }
                    } catch (e) {
                        content = `Error extracting content: ${e.message}`;
                    }

                    setChatHistory(prev => {
                        const newHistory = prev.filter(msg => msg.content !== "Sending request...");
                        return [...newHistory, { role: 'assistant', content: content }];
                    });

                    // Check for code edits in the response
                    console.log('🔍 Checking for code edits...');
                    console.log('  CodeEditParser available:', !!CodeEditParser);
                    console.log('  Current file:', currentFile);
                    console.log('  Response content length:', content.length);

                    if (CodeEditParser && currentFile) {
                        try {
                            const edits = CodeEditParser.parseCodeEdits(content);
                            console.log('📝 Detected code edits:', edits);
                            console.log('  Number of edits found:', edits.length);

                            if (edits && edits.length > 0) {
                                console.log('  Searching for edit matching current file:', currentFile);
                                // Find edit for current file
                                const editForCurrentFile = edits.find(e => {
                                    // If it's a markdown edit without a filepath, assume it's for the current file
                                    if (e.type === 'markdown' && !e.filepath) {
                                        e.filepath = currentFile; // Assign it now
                                        return true;
                                    }
                                    const matches = e.filepath === currentFile ||
                                        e.filepath.endsWith(currentFile) ||
                                        currentFile.endsWith(e.filepath);
                                    console.log(`  Checking ${e.filepath} against ${currentFile}: ${matches}`);
                                    return matches;
                                });

                                if (editForCurrentFile) {
                                    console.log('✅ Found edit for current file!', editForCurrentFile);
                                    setPendingEdit({
                                        filename: currentFile,
                                        original: code,
                                        modified: editForCurrentFile.newCode,
                                        metadata: editForCurrentFile
                                    });
                                } else {
                                    console.warn('⚠️ No edit found matching current file');
                                    console.log('  Available files in edits:', edits.map(e => e.filepath));
                                }
                            } else {
                                console.log('ℹ️ No code edits detected in response');
                            }
                        } catch (e) {
                            console.error('❌ Error parsing code edits:', e);
                        }
                    } else {
                        if (!CodeEditParser) console.warn('⚠️ CodeEditParser not loaded');
                        if (!currentFile) console.log('ℹ️ No file currently open');
                    }
                } else {
                    const errorMsg = response.details
                        ? `Error: ${response.error}\nDetails: ${JSON.stringify(response.details, null, 2)}`
                        : `Error: ${response.error}`;
                    setChatHistory(prev => [...prev, { role: 'system', content: errorMsg }]);
                }

            } catch (e) {
                console.error(e);
                setChatHistory(prev => [...prev, { role: 'system', content: `Error: ${e.message}` }]);
            }
        }
    };

    const [isCreatingFile, setIsCreatingFile] = useState(false);
    const [newFileName, setNewFileName] = useState("");

    const startCreateFile = () => {
        setIsCreatingFile(true);
        setNewFileName("");
    };

    const cancelCreateFile = () => {
        setIsCreatingFile(false);
        setNewFileName("");
    };

    const handleCreateFileKeyDown = async (e) => {
        if (e.key === 'Enter') {
            const filename = newFileName.trim();
            if (!filename) return;

            if (files.includes(filename)) {
                if (!confirm(`File '${filename}' already exists. Overwrite?`)) return;
            }

            const result = await ipcRenderer.invoke('fs:writeFile', filename, "");
            if (result.success) {
                await loadFiles();
                openFile(filename);
                setIsCreatingFile(false);
                setNewFileName("");
            } else {
                alert(`Error creating file: ${result.error}`);
            }
        } else if (e.key === 'Escape') {
            cancelCreateFile();
        }
    };

    const termRef = useRef(null);
    const xtermRef = useRef(null);

    // Initialize XTerm
    useEffect(() => {
        if (!termRef.current) return;

        const term = new Terminal({
            cursorBlink: true,
            theme: {
                background: '#1e1e1e',
                foreground: '#ffffff'
            },
            fontFamily: 'Menlo, Monaco, "Courier New", monospace',
            fontSize: 12,
            convertEol: true // Important for proper line endings
        });

        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);

        term.open(termRef.current);
        fitAddon.fit();

        xtermRef.current = term;

        // Initialize backend terminal
        ipcRenderer.invoke('term:create');

        // Handle input
        term.onData(data => {
            ipcRenderer.invoke('term:input', data);
        });

        // Handle output
        const handleTermData = (event, data) => {
            term.write(data);
        };
        ipcRenderer.on('term:data', handleTermData);

        // Handle resize
        const resizeObserver = new ResizeObserver(() => {
            try {
                fitAddon.fit();
            } catch (e) {
                // Ignore resize errors
            }
        });
        resizeObserver.observe(termRef.current);

        return () => {
            term.dispose();
            ipcRenderer.removeAllListeners('term:data');
            resizeObserver.disconnect();
        };
    }, []);

    const runCurrentFile = () => {
        if (!currentFile) return;
        // Send command to running terminal
        let cmd = '';
        if (currentFile.endsWith('.js')) {
            cmd = `node "${currentFile}"\r`;
        } else if (currentFile.endsWith('.py')) {
            cmd = `python3 "${currentFile}"\r`;
        } else if (currentFile.endsWith('.sh')) {
            cmd = `bash "${currentFile}"\r`;
        } else {
            cmd = `echo "Don't know how to run ${currentFile}"\r`;
        }

        if (cmd) {
            ipcRenderer.invoke('term:input', cmd);
        }
    };

    // AI Code Edit Handlers
    const handleAcceptEdit = async () => {
        if (!pendingEdit) return;

        // Apply the edit to the editor
        setCode(pendingEdit.modified);

        // Save to file
        const result = await ipcRenderer.invoke('fs:writeFile', pendingEdit.filename, pendingEdit.modified);

        if (result.success) {
            setChatHistory(prev => [...prev, {
                role: 'system',
                content: `✓ Applied changes to ${pendingEdit.filename}`
            }]);
        } else {
            setChatHistory(prev => [...prev, {
                role: 'system',
                content: `Error applying changes: ${result.error}`
            }]);
        }

        setPendingEdit(null);
    };

    const handleRejectEdit = () => {
        setChatHistory(prev => [...prev, {
            role: 'system',
            content: `Rejected proposed changes to ${pendingEdit?.filename}`
        }]);
        setPendingEdit(null);
    };

    // Plan Approval Handlers
    const handleApprovePlan = async (plan) => {
        setShowPlanViewer(false);

        // Create task
        const taskId = stateManager.createTask(chatHistory[chatHistory.length - 1].content, plan);
        const task = stateManager.getTask(taskId);
        setCurrentTask(task);

        setChatHistory(prev => [...prev, {
            role: 'system',
            content: `✅ Plan approved. Executing ${plan.totalSteps} steps...`
        }]);

        // Set up LLM request function for planner/executor
        const llmRequestFn = async (context) => {
            // Inject API Key into context (MUST be done before request)
            const fullContext = {
                ...context,
                apiKey: apiKey
            };

            const configToSend = {
                url: modelConfig.url,
                method: modelConfig.method,
                headers: modelConfig.headers, // Send as string for Handlebars templating
                body: modelConfig.body
            };

            const response = await ipcRenderer.invoke('llm:request', configToSend, fullContext);

            if (!response.success) {
                throw new Error(response.error);
            }

            const content = get(response.data, modelConfig.responsePath);
            return content || JSON.stringify(response.data);
        };

        // Execute plan using AgentGraph
        try {
            // Ensure executor has the LLM request function
            executor.llmRequest = llmRequestFn;

            // Execute via Graph
            await agentGraph.execute(taskId, plan);

            setCurrentTask(stateManager.getTask(taskId));

            setChatHistory(prev => [...prev, {
                role: 'system',
                content: `✅ Task completed successfully!`
            }]);
        } catch (error) {
            console.error('Execution failed:', error);
            setChatHistory(prev => [...prev, {
                role: 'system',
                content: `❌ Execution failed: ${error.message}`
            }]);
        }
    };

    const handleRejectPlan = () => {
        setShowPlanViewer(false);
        setExecutionPlan(null);
        setChatHistory(prev => [...prev, {
            role: 'system',
            content: '❌ Plan rejected. You can refine your request or try again.'
        }]);
    };

    return (
        <div style={{ display: 'flex', height: '100vh', width: '100vw', position: 'relative' }}>

            {/* Plan Viewer for Multi-Step Tasks */}
            {showPlanViewer && executionPlan && (
                <PlanViewer
                    plan={executionPlan}
                    onApprove={handleApprovePlan}
                    onReject={handleRejectPlan}
                />
            )}

            {/* Settings Modal */}
            {showSettings && (
                <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', zIndex: 100, overflowY: 'auto' }}>
                    <div style={{ maxWidth: '800px', margin: '0 auto', padding: '20px' }}>
                        <div style={{ marginBottom: '20px' }}>
                            <label style={{ color: 'white', display: 'block' }}>API Key</label>
                            <input
                                type="password"
                                value={apiKey}
                                onChange={e => setApiKey(e.target.value)}
                                style={{ width: '100%', padding: '8px' }}
                            />
                        </div>
                        <ModelConfig
                            initialConfig={modelConfig}
                            onSave={(cfg) => {
                                setModelConfig(cfg);
                                setShowSettings(false);
                            }}
                        />
                        <button onClick={() => setShowSettings(false)} style={{ margin: '0 20px', padding: '10px' }}>Cancel</button>
                    </div>
                </div>
            )}

            {/* Sidebar */}
            <div style={{ width: '250px', background: '#1e1e1e', color: 'white', borderRight: '1px solid #333', padding: '10px', display: 'flex', flexDirection: 'column' }}>
                <h3>Antigravity</h3>
                {workingDir && (
                    <div
                        style={{
                            fontSize: '11px',
                            color: '#858585',
                            marginBottom: '10px',
                            padding: '5px',
                            background: '#1e1e1e',
                            borderRadius: '3px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontFamily: 'monospace'
                        }}
                        title={workingDir}
                    >
                        📁 {workingDir}
                    </div>
                )}
                <button onClick={() => setShowSettings(true)} style={{ width: '100%', padding: '5px', marginBottom: '10px', cursor: 'pointer' }}>
                    ⚙️ Settings
                </button>
                <button onClick={startCreateFile} style={{ width: '100%', padding: '5px', marginBottom: '10px', cursor: 'pointer', background: '#007acc', color: 'white', border: 'none' }}>
                    + New File
                </button>

                {isCreatingFile && (
                    <div style={{ marginBottom: '10px' }}>
                        <input
                            autoFocus
                            type="text"
                            value={newFileName}
                            onChange={(e) => setNewFileName(e.target.value)}
                            onKeyDown={handleCreateFileKeyDown}
                            onBlur={cancelCreateFile}
                            placeholder="filename.js"
                            style={{ width: '100%', padding: '5px' }}
                        />
                    </div>
                )}

                <div style={{ flex: 1, overflowY: 'auto' }} onClick={() => setContextMenu(null)}>
                    {files.map(file => (
                        <div key={file}>
                            {renamingFile === file ? (
                                <input
                                    autoFocus
                                    type="text"
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            renameFile(file, newName);
                                        } else if (e.key === 'Escape') {
                                            setRenamingFile(null);
                                            setNewName('');
                                        }
                                    }}
                                    onBlur={() => {
                                        setRenamingFile(null);
                                        setNewName('');
                                    }}
                                    style={{
                                        width: '100%',
                                        padding: '5px',
                                        background: '#333',
                                        color: 'white',
                                        border: '1px solid #007acc'
                                    }}
                                />
                            ) : (
                                <div
                                    draggable="true"
                                    onDragStart={(e) => {
                                        e.dataTransfer.setData('filename', file);
                                        e.dataTransfer.effectAllowed = 'copy';
                                    }}
                                    onClick={() => openFile(file)}
                                    onContextMenu={(e) => {
                                        e.preventDefault();
                                        setContextMenu({
                                            x: e.clientX,
                                            y: e.clientY,
                                            file: file
                                        });
                                    }}
                                    style={{
                                        padding: '5px',
                                        cursor: 'pointer',
                                        background: currentFile === file ? '#333' : 'transparent'
                                    }}
                                >
                                    {file}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Context Menu */}
            {contextMenu && (
                <div
                    style={{
                        position: 'fixed',
                        top: contextMenu.y,
                        left: contextMenu.x,
                        background: '#2d2d2d',
                        border: '1px solid #454545',
                        borderRadius: '4px',
                        padding: '4px 0',
                        zIndex: 10000,
                        minWidth: '180px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.5)'
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div
                        onClick={() => {
                            setRenamingFile(contextMenu.file);
                            setNewName(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: 'white',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        ✏️ Rename
                    </div>
                    <div
                        onClick={() => {
                            duplicateFile(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: 'white',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        📄 Duplicate
                    </div>
                    <div
                        onClick={() => {
                            deleteFile(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: '#f48771',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        🗑️ Delete
                    </div>
                    <div style={{ borderTop: '1px solid #454545', margin: '4px 0' }} />
                    <div
                        onClick={() => {
                            copyPathToClipboard(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: 'white',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        📋 Copy Relative Path
                    </div>
                    <div
                        onClick={() => {
                            copyAbsolutePathToClipboard(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: 'white',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        📋 Copy Absolute Path
                    </div>
                    <div
                        onClick={() => {
                            revealInFinder(contextMenu.file);
                            setContextMenu(null);
                        }}
                        style={{
                            padding: '6px 12px',
                            cursor: 'pointer',
                            color: 'white',
                            fontSize: '13px'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#094771'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                    >
                        📂 Reveal in Finder
                    </div>
                </div>
            )}

            {/* Main Content Area (Editor + Terminal) */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>

                {/* Editor Toolbar */}
                <div style={{ padding: '5px', background: '#252526', borderBottom: '1px solid #333', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{currentFile || "No file selected"}</span>
                    <div>
                        <button onClick={saveFile}>Save</button>
                        <button onClick={runCurrentFile} style={{ background: '#4CAF50', color: 'white', border: 'none', padding: '2px 6px', cursor: 'pointer', marginLeft: '5px' }}>Run</button>
                    </div>
                </div>

                {/* Editor */}
                <div style={{ flex: 1, position: 'relative' }}>
                    {pendingEdit ? (
                        <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                            {/* Review Toolbar */}
                            <div style={{
                                padding: '10px',
                                background: '#2d2d2d',
                                borderBottom: '1px solid #3c3c3c',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <div style={{ color: '#cccccc', fontSize: '13px' }}>
                                    <span style={{ fontWeight: 'bold', color: 'white' }}>Reviewing Changes:</span> {pendingEdit.filename}
                                </div>
                                <div style={{ display: 'flex', gap: '10px' }}>
                                    <button
                                        onClick={handleRejectEdit}
                                        style={{
                                            padding: '6px 12px',
                                            background: '#3c3c3c',
                                            color: 'white',
                                            border: '1px solid #555',
                                            borderRadius: '3px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Reject
                                    </button>
                                    <button
                                        onClick={handleAcceptEdit}
                                        style={{
                                            padding: '6px 12px',
                                            background: '#28a745',
                                            color: 'white',
                                            border: 'none',
                                            borderRadius: '3px',
                                            cursor: 'pointer',
                                            fontWeight: 'bold'
                                        }}
                                    >
                                        Accept Changes
                                    </button>
                                </div>
                            </div>
                            <div style={{ flex: 1 }}>
                                <DiffEditor
                                    height="100%"
                                    original={pendingEdit.original}
                                    modified={pendingEdit.modified}
                                    language="javascript" // TODO: Detect language dynamically
                                    theme="vs-dark"
                                    options={{
                                        renderSideBySide: true,
                                        readOnly: true,
                                        minimap: { enabled: false }
                                    }}
                                />
                            </div>
                        </div>
                    ) : (
                        <Editor
                            height="100%"
                            defaultLanguage="javascript"
                            theme="vs-dark"
                            value={code}
                            onChange={setCode}
                        />
                    )}
                </div>

                {/* Terminal Panel */}
                <div style={{ height: '200px', background: '#1e1e1e', borderTop: '1px solid #333', display: 'flex', flexDirection: 'column', color: '#cccccc', fontFamily: 'monospace', fontSize: '12px' }}>
                    <div style={{ flex: 1, background: '#1e1e1e', color: 'white', fontFamily: 'monospace', fontSize: '12px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                        <div ref={termRef} style={{ flex: 1, width: '100%', height: '100%' }} />
                    </div>
                </div>
            </div>

            {/* Chat Panel */}
            <div style={{ width: '350px', borderLeft: '1px solid #333', display: 'flex', flexDirection: 'column', background: '#1e1e1e' }}>
                <div style={{ padding: '10px', borderBottom: '1px solid #333', background: '#252526', fontWeight: 'bold', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>AI Assistant</span>
                    <div style={{ display: 'flex', gap: '5px' }}>
                        <button
                            onClick={() => setAgenticMode(!agenticMode)}
                            style={{
                                background: agenticMode ? '#007bff' : '#3c3c3c',
                                color: 'white',
                                border: 'none',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '10px',
                                fontWeight: 'bold'
                            }}
                            title={agenticMode ? 'Switch to Simple Mode' : 'Switch to Agentic Mode'}
                        >
                            {agenticMode ? '🤖 AGENT' : '💬 SIMPLE'}
                        </button>
                        <button onClick={() => setShowSettings(true)} style={{ background: '#555', color: 'white', padding: '5px 10px', border: 'none', cursor: 'pointer' }}>⚙️</button>
                    </div>
                </div>

                {/* Agent Progress Tracker */}
                {currentTask && (
                    <div style={{ padding: '10px', borderBottom: '1px solid #333' }}>
                        <AgentProgress
                            task={currentTask}
                            onPause={() => console.log('Pause not yet implemented')}
                            onResume={() => console.log('Resume not yet implemented')}
                            onCancel={() => setCurrentTask(null)}
                        />
                    </div>
                )}

                <div style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
                    {chatHistory.map((msg, i) => (
                        <div key={i} style={{ marginBottom: '10px', alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start', background: msg.role === 'user' ? '#007acc' : '#333', padding: '8px', borderRadius: '5px', maxWidth: '90%' }}>
                            <strong>{msg.role}:</strong> <pre style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit' }}>{msg.content}</pre>
                        </div>
                    ))}
                </div>
                {/* Chat Input */}
                <div
                    style={{
                        padding: '10px',
                        borderTop: '1px solid #333',
                        background: isDragOver ? '#094771' : 'transparent',
                        transition: 'background 0.2s'
                    }}
                    onDrop={handleFileDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                >
                    {/* Attached Files Badges */}
                    {attachedFiles.length > 0 && (
                        <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '5px',
                            marginBottom: '10px'
                        }}>
                            {attachedFiles.map(file => (
                                <div
                                    key={file.name}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        background: '#007acc',
                                        color: 'white',
                                        padding: '4px 8px',
                                        borderRadius: '12px',
                                        fontSize: '12px',
                                        fontFamily: 'monospace'
                                    }}
                                >
                                    <span>📎 {file.name}</span>
                                    <button
                                        onClick={() => removeAttachedFile(file.name)}
                                        style={{
                                            background: 'transparent',
                                            border: 'none',
                                            color: 'white',
                                            cursor: 'pointer',
                                            padding: '0 2px',
                                            fontSize: '14px'
                                        }}
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {isDragOver && (
                        <div style={{
                            color: '#4fc3f7',
                            fontSize: '12px',
                            marginBottom: '5px',
                            textAlign: 'center'
                        }}>
                            📁 Drop file to attach
                        </div>
                    )}

                    <textarea
                        style={{ width: '100%', height: '60px', background: '#3c3c3c', color: 'white', border: 'none', padding: '5px' }}
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                        placeholder="Ask AI..."
                    />
                </div>
            </div>
        </div>
    );
}

export default App;
