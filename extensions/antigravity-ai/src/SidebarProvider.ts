import * as vscode from "vscode";
import { makeRequest, RequestConfig } from "./UniversalClient";

export class SidebarProvider implements vscode.WebviewViewProvider {
    _view?: vscode.WebviewView;
    _doc?: vscode.TextDocument;

    constructor(private readonly _extensionUri: vscode.Uri) { }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri],
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {
                case "onInfo": {
                    if (!data.value) {
                        return;
                    }
                    vscode.window.showInformationMessage(data.value);
                    break;
                }
                case "onError": {
                    if (!data.value) {
                        return;
                    }
                    vscode.window.showErrorMessage(data.value);
                    break;
                }
                case "askAI": {
                    const userPrompt = data.value;

                    // Get Configuration
                    const config = vscode.workspace.getConfiguration('antigravity');
                    const endpointUrl = config.get<string>('endpointUrl') || "";
                    const headers = config.get<Record<string, string>>('headers') || {};
                    const bodyTemplate = config.get<string>('bodyTemplate') || "";
                    const responsePath = config.get<string>('responsePath') || "data";
                    // In a real app, apiKey should be stored in SecretStorage, not settings.json
                    // For this prototype, we'll assume the user puts the literal key in settings or we prompt for it.
                    // But to support the {{apiKey}} template, we need to pass it.
                    // Let's add a configuration setting for it or just assume it's in the headers directly if hardcoded.
                    // Better: Let's add a dummy apiKey to context for now, or read from env/settings.
                    const apiKey = config.get<string>('apiKey') || "YOUR_API_KEY";

                    const reqConfig: RequestConfig = {
                        url: endpointUrl,
                        method: "POST",
                        headers: headers,
                        bodyTemplate: bodyTemplate
                    };

                    const context = {
                        user_prompt: userPrompt,
                        system_prompt: "You are a helpful coding assistant.",
                        apiKey: apiKey
                    };

                    // Send "Thinking..."
                    webviewView.webview.postMessage({ type: 'addMessage', value: { role: 'system', content: 'Thinking...' } });

                    const result = await makeRequest(reqConfig, context);

                    if (result.success) {
                        // Extract response
                        const content = this.extractValue(result.data, responsePath);
                        webviewView.webview.postMessage({ type: 'addMessage', value: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content, null, 2) } });
                    } else {
                        webviewView.webview.postMessage({ type: 'addMessage', value: { role: 'system', content: `Error: ${result.error}` } });
                    }
                    break;
                }
            }
        });
    }

    private extractValue(obj: any, path: string): any {
        return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        const styleResetUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, "media", "reset.css")
        );
        const styleVSCodeUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, "media", "vscode.css")
        );
        const scriptUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this._extensionUri, "media", "main.js")
        );

        return `<!DOCTYPE html>
			<html lang="en">
			<head>
				<meta charset="UTF-8">
				<meta name="viewport" content="width=device-width, initial-scale=1.0">
				<link href="${styleResetUri}" rel="stylesheet">
				<link href="${styleVSCodeUri}" rel="stylesheet">
                <style>
                    body { padding: 10px; }
                    .chat-container { display: flex; flex-direction: column; height: 100vh; }
                    .messages { flex: 1; overflow-y: auto; margin-bottom: 10px; }
                    .message { margin-bottom: 10px; padding: 5px; border-radius: 3px; }
                    .user { background: var(--vscode-button-background); color: var(--vscode-button-foreground); align-self: flex-end; }
                    .assistant { background: var(--vscode-editor-background); border: 1px solid var(--vscode-widget-border); }
                    .system { font-style: italic; color: var(--vscode-descriptionForeground); }
                    textarea { width: 100%; height: 60px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
                </style>
			</head>
			<body>
                <div class="chat-container">
                    <div class="messages" id="messages"></div>
                    <textarea id="input" placeholder="Ask AI... (Configure in Settings)"></textarea>
                </div>
				<script src="${scriptUri}"></script>
			</body>
			</html>`;
    }
}
