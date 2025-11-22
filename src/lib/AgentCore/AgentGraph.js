import { StateGraph, END } from './StateGraph.js';

/**
 * AgentGraph - LangGraph-based implementation of the execution loop
 * Replaces the simple loop in Executor with a structured StateGraph
 */

class AgentGraph {
    constructor(executor) {
        this.executor = executor;
        this.graph = this._buildGraph();
    }

    _buildGraph() {
        const workflow = new StateGraph();

        // Node: Execute Single Step
        workflow.addNode("execute_step", async (state) => {
            const { taskId, plan, currentStepIndex } = state;

            // Safety check
            if (!plan || !plan.steps || currentStepIndex >= plan.steps.length) {
                return { complete: true };
            }

            const step = plan.steps[currentStepIndex];

            try {
                // Check dependencies
                if (!this.executor._areDependenciesMet(step, taskId)) {
                    this.executor.stateManager.updateProgress(taskId, step.id, 'failed', { error: 'Dependencies not met' });
                    return { error: 'Dependencies not met', complete: true };
                }

                // Update status
                this.executor.stateManager.updateProgress(taskId, step.id, 'running');

                // Execute
                const result = await this.executor.executeStep(step, taskId);

                // Validate
                if (await this.executor.validateStep(step, result)) {
                    this.executor.stateManager.updateProgress(taskId, step.id, 'complete', { result });
                    this.executor.stateManager.updateScratchpad(taskId, {
                        note: `Completed: ${step.description}`,
                        context: { [step.id]: result }
                    });

                    return {
                        currentStepIndex: currentStepIndex + 1,
                        results: { [step.id]: result }
                    };
                } else {
                    throw new Error('Validation failed');
                }
            } catch (error) {
                console.error(`Step ${step.id} failed:`, error);

                // Mark as failed and stop execution to prevent infinite loop
                this.executor.stateManager.updateProgress(taskId, step.id, 'failed', { error: error.message });
                this.executor.stateManager.updateScratchpad(taskId, {
                    error: `Step ${step.id} failed: ${error.message}`
                });

                return { error: error.message, complete: true };
            }
        });

        // Node: Check Completion
        workflow.addNode("check_completion", async (state) => {
            const { plan, currentStepIndex, error, complete } = state;

            // Stop if explicitly marked complete or if there's an error
            if (complete || error) {
                return { complete: true };
            }

            // Stop if all steps are done
            if (currentStepIndex >= plan.steps.length) {
                return { complete: true };
            }

            return { complete: false };
        });

        // Define Flow
        workflow.setEntryPoint("check_completion");

        // Conditional Edge
        workflow.addConditionalEdges(
            "check_completion",
            (state) => state.complete ? "end" : "continue",
            {
                "end": END,
                "continue": "execute_step"
            }
        );

        // Edge back
        workflow.addEdge("execute_step", "check_completion");

        return workflow.compile();
    }

    async execute(taskId, plan) {
        const initialState = {
            taskId,
            plan,
            currentStepIndex: 0,
            results: {},
            error: null,
            complete: false
        };

        // Invoke the graph
        // LangGraph.js invoke returns the final state
        return await this.graph.invoke(initialState);
    }
}

export default AgentGraph;
