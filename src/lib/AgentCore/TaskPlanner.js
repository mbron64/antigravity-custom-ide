/**
 * TaskPlanner - Decomposes user requests into executable plans
 * Uses LLM to analyze intent and generate structured step-by-step plans
 */

class TaskPlanner {
    constructor(llmRequestFn) {
        this.llmRequest = llmRequestFn; // Function to call LLM
    }

    /**
     * Create an execution plan from user intent
     * @param {string} userIntent - User's request
     * @param {Object} context - Current codebase context
     * @returns {Promise<Object>} Structured plan
     */
    async createPlan(userIntent, context = {}) {
        const systemPrompt = this._buildPlanningPrompt(context);

        const response = await this.llmRequest({
            system_prompt: systemPrompt,
            user_prompt: `Create a detailed implementation plan for: ${userIntent}

Current context:
- Files: ${JSON.stringify(context.files || [])}
- Current file: ${context.currentFile || 'none'}

Return ONLY a JSON object with this structure:
{
  "intent": "brief description",
  "steps": [
    {
      "id": "step-1",
      "description": "what to do",
      "type": "create_file|modify_file|delete_file|run_command",
      "target": "file path or command",
      "dependencies": [],
      "estimatedComplexity": "low|medium|high"
    }
  ]
}`
        });

        try {
            const plan = this._extractPlan(response);
            return this._validateAndEnhancePlan(plan, context);
        } catch (error) {
            console.error('Plan extraction failed:', error);
            // Fallback: create simple single-step plan
            return this._createFallbackPlan(userIntent, context);
        }
    }

    /**
     * Build system prompt for planning
     */
    _buildPlanningPrompt(context) {
        return `You are a task planning agent for an AI coding assistant.

Your job is to break down user requests into clear, executable steps.

Guidelines:
1. Each step should be atomic and testable
2. Order steps by dependencies (what must happen first)
3. Specify exact file targets for each operation
4. Estimate complexity honestly (low/medium/high)
5. Keep plans concise but complete (typically 2-7 steps)
6. Consider existing code structure

Step types:
- create_file: Create a new file
- modify_file: Edit an existing file
- delete_file: Remove a file
- run_command: Execute a terminal command

Return ONLY valid JSON, no markdown, no explanations.`;
    }

    /**
     * Extract plan JSON from LLM response
     */
    _extractPlan(response) {
        let text = response;

        // Try to extract JSON from markdown code blocks
        const codeBlockMatch = text.match(/```json\s*([\s\S]*?)```/);
        if (codeBlockMatch) {
            text = codeBlockMatch[1];
        }

        // Remove markdown formatting
        text = text.replace(/```/g, '').trim();

        // Find JSON object
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            return JSON.parse(jsonMatch[0]);
        }

        throw new Error('No valid JSON found in response');
    }

    /**
     * Validate and enhance the generated plan
     */
    _validateAndEnhancePlan(plan, context) {
        if (!plan.intent || !plan.steps || !Array.isArray(plan.steps)) {
            throw new Error('Invalid plan structure');
        }

        // Add IDs if missing
        plan.steps = plan.steps.map((step, idx) => ({
            id: step.id || `step-${idx + 1}`,
            description: step.description || 'Unnamed step',
            type: step.type || 'modify_file',
            target: step.target || context.currentFile || '',
            dependencies: step.dependencies || [],
            estimatedComplexity: step.estimatedComplexity || 'medium',
            ...step
        }));

        // Validate dependencies
        const stepIds = new Set(plan.steps.map(s => s.id));
        plan.steps.forEach(step => {
            step.dependencies = step.dependencies.filter(dep => stepIds.has(dep));
        });

        // Add metadata
        plan.totalSteps = plan.steps.length;
        plan.estimatedDuration = this._estimateDuration(plan.steps);
        plan.createdAt = Date.now();

        return plan;
    }

    /**
     * Create fallback plan when LLM fails
     */
    _createFallbackPlan(userIntent, context) {
        return {
            intent: userIntent,
            steps: [
                {
                    id: 'step-1',
                    description: `Implement: ${userIntent}`,
                    type: 'modify_file',
                    target: context.currentFile || 'unknown',
                    dependencies: [],
                    estimatedComplexity: 'medium'
                }
            ],
            totalSteps: 1,
            estimatedDuration: 30,
            createdAt: Date.now(),
            fallback: true
        };
    }

    /**
     * Estimate plan duration in seconds
     */
    _estimateDuration(steps) {
        const complexityWeights = {
            low: 15,
            medium: 30,
            high: 60
        };

        return steps.reduce((total, step) => {
            return total + (complexityWeights[step.estimatedComplexity] || 30);
        }, 0);
    }

    /**
     * Refine a plan based on feedback
     */
    async refinePlan(plan, feedback) {
        const systemPrompt = 'You are refining an implementation plan based on user feedback.';

        const response = await this.llmRequest({
            system_prompt: systemPrompt,
            user_prompt: `Original plan:
${JSON.stringify(plan, null, 2)}

Feedback: ${feedback}

Return an improved JSON plan with the same structure.`
        });

        return this._extractPlan(response);
    }
}

export default TaskPlanner;
