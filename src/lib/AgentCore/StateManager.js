/**
 * StateManager - Central state management for agent tasks
 * Manages scratchpad, progress tracking, and task history
 */

class StateManager {
    constructor() {
        this.tasks = new Map();
        this.activeTasks = new Set();
    }

    /**
     * Create a new agent task
     * @param {string} userIntent - Original user request
     * @param {Object} plan - Execution plan with steps
     * @returns {string} taskId
     */
    createTask(userIntent, plan) {
        const taskId = `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

        const task = {
            id: taskId,
            userIntent,
            plan,
            status: 'created',
            createdAt: Date.now(),
            updatedAt: Date.now(),
            scratchpad: {
                context: {},
                notes: [],
                decisions: [],
                errors: []
            },
            progress: {
                total: plan.steps.length,
                completed: 0,
                current: null,
                steps: plan.steps.map(step => ({
                    id: step.id,
                    status: 'pending', // pending, running, complete, failed
                    result: null,
                    error: null,
                    startedAt: null,
                    completedAt: null
                }))
            },
            history: []
        };

        this.tasks.set(taskId, task);
        this.activeTasks.add(taskId);
        this._logHistory(taskId, 'created', 'Task created');

        return taskId;
    }

    /**
     * Update progress for a specific step
     * @param {string} taskId 
     * @param {string} stepId 
     * @param {string} status - 'pending'|'running'|'complete'|'failed'
     * @param {Object} data - Optional result or error data
     */
    updateProgress(taskId, stepId, status, data = {}) {
        const task = this.tasks.get(taskId);
        if (!task) throw new Error(`Task ${taskId} not found`);

        const stepProgress = task.progress.steps.find(s => s.id === stepId);
        if (!stepProgress) throw new Error(`Step ${stepId} not found`);

        stepProgress.status = status;

        if (status === 'running') {
            stepProgress.startedAt = Date.now();
            task.progress.current = stepId;
        } else if (status === 'complete') {
            stepProgress.completedAt = Date.now();
            stepProgress.result = data.result;
            task.progress.completed++;
            task.progress.current = null;
        } else if (status === 'failed') {
            stepProgress.completedAt = Date.now();
            stepProgress.error = data.error;
            task.progress.current = null;
        }

        task.updatedAt = Date.now();
        this._logHistory(taskId, 'progress_update', `Step ${stepId}: ${status}`);

        // Check if all steps complete
        if (task.progress.completed === task.progress.total) {
            task.status = 'complete';
            this.activeTasks.delete(taskId);
            this._logHistory(taskId, 'complete', 'All steps completed');
        }
    }

    /**
     * Get or update scratchpad data
     * @param {string} taskId 
     * @param {Object} updates - Optional updates to merge
     * @returns {Object} scratchpad
     */
    getScratchpad(taskId) {
        const task = this.tasks.get(taskId);
        if (!task) throw new Error(`Task ${taskId} not found`);
        return task.scratchpad;
    }

    updateScratchpad(taskId, updates) {
        const task = this.tasks.get(taskId);
        if (!task) throw new Error(`Task ${taskId} not found`);

        if (updates.context) {
            task.scratchpad.context = { ...task.scratchpad.context, ...updates.context };
        }
        if (updates.note) {
            task.scratchpad.notes.push({
                timestamp: Date.now(),
                content: updates.note
            });
        }
        if (updates.decision) {
            task.scratchpad.decisions.push({
                timestamp: Date.now(),
                content: updates.decision
            });
        }
        if (updates.error) {
            task.scratchpad.errors.push({
                timestamp: Date.now(),
                content: updates.error
            });
        }

        task.updatedAt = Date.now();
        this._logHistory(taskId, 'scratchpad_update', 'Scratchpad updated');
    }

    /**
     * Get accumulated context for a task
     * @param {string} taskId 
     * @returns {Object} context including history and scratchpad
     */
    getTaskContext(taskId) {
        const task = this.tasks.get(taskId);
        if (!task) throw new Error(`Task ${taskId} not found`);

        return {
            userIntent: task.userIntent,
            plan: task.plan,
            progress: task.progress,
            scratchpad: task.scratchpad,
            completedSteps: task.progress.steps
                .filter(s => s.status === 'complete')
                .map(s => ({
                    id: s.id,
                    result: s.result
                })),
            history: task.history
        };
    }

    /**
     * Rollback to a specific step
     * @param {string} taskId 
     * @param {string} toStepId 
     */
    rollback(taskId, toStepId) {
        const task = this.tasks.get(taskId);
        if (!task) throw new Error(`Task ${taskId} not found`);

        const stepIndex = task.progress.steps.findIndex(s => s.id === toStepId);
        if (stepIndex === -1) throw new Error(`Step ${toStepId} not found`);

        // Reset all steps after target
        for (let i = stepIndex + 1; i < task.progress.steps.length; i++) {
            task.progress.steps[i].status = 'pending';
            task.progress.steps[i].result = null;
            task.progress.steps[i].error = null;
        }

        task.progress.completed = stepIndex + 1;
        task.progress.current = null;
        task.updatedAt = Date.now();
        this._logHistory(taskId, 'rollback', `Rolled back to ${toStepId}`);
    }

    /**
     * Get task by ID
     */
    getTask(taskId) {
        return this.tasks.get(taskId);
    }

    /**
     * Get all active tasks
     */
    getActiveTasks() {
        return Array.from(this.activeTasks).map(id => this.tasks.get(id));
    }

    /**
     * Internal: log to task history
     */
    _logHistory(taskId, type, message) {
        const task = this.tasks.get(taskId);
        if (task) {
            task.history.push({
                timestamp: Date.now(),
                type,
                message
            });
        }
    }

    /**
     * Persist to localStorage
     */
    persist() {
        const data = {
            tasks: Array.from(this.tasks.entries()),
            activeTasks: Array.from(this.activeTasks)
        };
        localStorage.setItem('agentState', JSON.stringify(data));
    }

    /**
     * Restore from localStorage
     */
    restore() {
        const stored = localStorage.getItem('agentState');
        if (stored) {
            const data = JSON.parse(stored);
            this.tasks = new Map(data.tasks);
            this.activeTasks = new Set(data.activeTasks);
        }
    }
}

// Singleton instance
const stateManager = new StateManager();

// Export for use in renderer
export default StateManager;

// Also attach to window for inline use (optional, keeping for now if needed elsewhere)
if (typeof window !== 'undefined') {
    window.stateManager = stateManager;
}
