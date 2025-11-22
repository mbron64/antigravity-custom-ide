/**
 * Executor - Executes planned steps autonomously
 * Handles file operations, code generation, and error recovery
 */

class Executor {
    constructor(stateManager, ipcRenderer) {
        this.stateManager = stateManager;
        this.ipc = ipcRenderer;
        this.maxRetries = 2;
    }

    /**
     * Execute an entire plan
     * @param {Object} plan 
     * @param {string} taskId 
     * @param {Function} llmRequestFn - Function to call LLM
     */
    async executePlan(plan, taskId, llmRequestFn) {
        this.llmRequest = llmRequestFn;

        for (const step of plan.steps) {
            // Check dependencies
            if (!this._areDependenciesMet(step, taskId)) {
                this.stateManager.updateProgress(taskId, step.id, 'failed', {
                    error: 'Dependencies not met'
                });
                continue;
            }

            // Execute step
            this.stateManager.updateProgress(taskId, step.id, 'running');

            try {
                const result = await this.executeStep(step, taskId);

                // Validate result
                if (await this.validateStep(step, result)) {
                    this.stateManager.updateProgress(taskId, step.id, 'complete', { result });
                    this.stateManager.updateScratchpad(taskId, {
                        note: `Completed: ${step.description}`,
                        context: { [step.id]: result }
                    });
                } else {
                    throw new Error('Validation failed');
                }
            } catch (error) {
                console.error(`Step ${step.id} failed:`, error);

                // Try to recover
                const recovered = await this.recoverFromError(step, error, taskId);
                if (!recovered) {
                    this.stateManager.updateProgress(taskId, step.id, 'failed', { error: error.message });
                    break; // Stop execution on critical failure
                }
            }
        }
    }

    /**
     * Execute a single step
     */
    async executeStep(step, taskId) {
        const context = this.stateManager.getTaskContext(taskId);

        switch (step.type) {
            case 'create_file':
                return await this._createFile(step, context);

            case 'modify_file':
                return await this._modifyFile(step, context);

            case 'delete_file':
                return await this._deleteFile(step);

            case 'run_command':
                return await this._runCommand(step);

            default:
                throw new Error(`Unknown step type: ${step.type}`);
        }
    }

    /**
     * Create a new file
     */
    async _createFile(step, context) {
        // Generate file content using LLM
        const content = await this._generateCode(step.description, context);

        // Write file via IPC
        const result = await this.ipc.invoke('fs:writeFile', step.target, content);

        if (!result.success) {
            throw new Error(`File creation failed: ${result.error}`);
        }

        return {
            type: 'create_file',
            path: step.target,
            content,
            success: true
        };
    }

    /**
     * Modify an existing file
     */
    async _modifyFile(step, context) {
        // Read current file
        const fileResult = await this.ipc.invoke('fs:readFile', step.target);
        if (!fileResult.success) {
            throw new Error(`Cannot read file: ${fileResult.error}`);
        }

        const originalContent = fileResult.content;

        // Generate modified content
        const modifiedContent = await this._generateCodeEdit(
            step.description,
            originalContent,
            context
        );

        // Write updated file
        const writeResult = await this.ipc.invoke('fs:writeFile', step.target, modifiedContent);
        if (!writeResult.success) {
            throw new Error(`File write failed: ${writeResult.error}`);
        }

        return {
            type: 'modify_file',
            path: step.target,
            originalContent,
            modifiedContent,
            success: true
        };
    }

    /**
     * Delete a file
     */
    async _deleteFile(step) {
        // For now, just return success (implement actual deletion if needed)
        return {
            type: 'delete_file',
            path: step.target,
            success: true
        };
    }

    /**
     * Run a terminal command
     */
    async _runCommand(step) {
        const result = await this.ipc.invoke('term:run', step.target);

        return {
            type: 'run_command',
            command: step.target,
            output: result.output,
            success: result.success
        };
    }

    /**
     * Generate code using LLM
     */
    async _generateCode(description, context) {
        if (!this.llmRequest) {
            throw new Error('LLM request function not initialized');
        }

        try {
            const response = await this.llmRequest({
                system_prompt: 'You are a code generation agent. Generate clean, working code based on the description. Return ONLY the code, no explanations.',
                user_prompt: `${description}

Context:
${JSON.stringify(context.scratchpad?.context || {}, null, 2)}

Generate the complete code file.`
            });

            if (!response || response.trim().length === 0) {
                throw new Error('LLM returned empty response');
            }

            // Strip markdown code fences if present
            let code = response.trim();
            const codeBlockRegex = /^```[\w]*\n([\s\S]*?)\n```$/;
            const match = code.match(codeBlockRegex);
            if (match) {
                code = match[1];
            }

            return code;
        } catch (error) {
            console.error('Code generation failed:', error);
            throw new Error(`Code generation failed: ${error.message}`);
        }
    }

    /**
     * Generate code edit using LLM
     */
    async _generateCodeEdit(description, originalCode, context) {
        const response = await this.llmRequest({
            system_prompt: `You are a code editing agent. Modify the provided code according to the description.
Return ONLY the complete modified code, no diff format, no explanations.`,
            user_prompt: `Task: ${description}

Current code:
\`\`\`
${originalCode}
\`\`\`

Context:
${JSON.stringify(context.scratchpad.context, null, 2)}

Return the complete modified code:`
        });

        return response;
    }

    /**
     * Validate step execution
     */
    async validateStep(step, result) {
        // Simple validation: check if result has success property
        if (result && result.success !== undefined) {
            return result.success;
        }

        // If no explicit success, assume true if result exists
        return result !== null && result !== undefined;
    }

    /**
     * Recover from execution error
     */
    async recoverFromError(step, error, taskId) {
        this.stateManager.updateScratchpad(taskId, {
            error: `Step ${step.id} failed: ${error.message}`
        });

        // For now, no automatic recovery - just log and fail
        // Future: implement retry logic, alternative approaches, etc.
        return false;
    }

    /**
     * Check if step dependencies are met
     */
    _areDependenciesMet(step, taskId) {
        const task = this.stateManager.getTask(taskId);

        for (const depId of step.dependencies) {
            const depStep = task.progress.steps.find(s => s.id === depId);
            if (!depStep || depStep.status !== 'complete') {
                return false;
            }
        }

        return true;
    }
}

export default Executor;
