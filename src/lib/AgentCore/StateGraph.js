/**
 * Custom StateGraph Implementation (LangGraph-inspired)
 * Simplified implementation for browser/Electron compatibility
 */

export const END = "__end__";

export class StateGraph {
    constructor() {
        this.nodes = new Map();
        this.edges = new Map();
        this.entryPoint = null;
    }

    addNode(name, action) {
        this.nodes.set(name, action);
        if (!this.edges.has(name)) {
            this.edges.set(name, []);
        }
        return this;
    }

    setEntryPoint(nodeName) {
        if (!this.nodes.has(nodeName)) {
            throw new Error(`Node ${nodeName} not found`);
        }
        this.entryPoint = nodeName;
        return this;
    }

    addEdge(fromNode, toNode) {
        if (!this.nodes.has(fromNode)) throw new Error(`Node ${fromNode} not found`);
        if (!this.nodes.has(toNode) && toNode !== END) throw new Error(`Node ${toNode} not found`);

        this.edges.get(fromNode).push({
            type: 'direct',
            target: toNode
        });
        return this;
    }

    addConditionalEdges(fromNode, condition, mapping) {
        if (!this.nodes.has(fromNode)) throw new Error(`Node ${fromNode} not found`);

        this.edges.get(fromNode).push({
            type: 'conditional',
            condition,
            mapping
        });
        return this;
    }

    compile() {
        if (!this.entryPoint) throw new Error('Graph must have an entry point');
        return new CompiledGraph(this);
    }
}

class CompiledGraph {
    constructor(graph) {
        this.graph = graph;
    }

    async invoke(initialState) {
        let currentState = { ...initialState };
        let currentNode = this.graph.entryPoint;

        while (currentNode && currentNode !== END) {
            const action = this.graph.nodes.get(currentNode);
            if (!action) throw new Error(`Node ${currentNode} not found`);

            try {
                const output = await action(currentState);
                currentState = { ...currentState, ...output };
            } catch (error) {
                console.error(`Error in node ${currentNode}:`, error);
                throw error;
            }

            const edges = this.graph.edges.get(currentNode);
            if (!edges || edges.length === 0) {
                currentNode = END;
            } else {
                const edge = edges[0];

                if (edge.type === 'direct') {
                    currentNode = edge.target;
                } else if (edge.type === 'conditional') {
                    const result = await edge.condition(currentState);
                    currentNode = edge.mapping ? edge.mapping[result] : result;
                }
            }
        }

        return currentState;
    }
}
