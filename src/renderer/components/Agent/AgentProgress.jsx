import React from 'react';

/**
 * AgentProgress - Visual progress tracker for multi-step agent tasks
 */
function AgentProgress({ task, onPause, onResume, onCancel }) {
    if (!task) return null;

    const { plan, progress } = task;
    const completionPercentage = (progress.completed / progress.total) * 100;

    const getStepIcon = (status) => {
        switch (status) {
            case 'complete': return '✓';
            case 'running': return '⏳';
            case 'failed': return '❌';
            default: return '⏸';
        }
    };

    const getStepColor = (status) => {
        switch (status) {
            case 'complete': return '#28a745';
            case 'running': return '#007bff';
            case 'failed': return '#dc3545';
            default: return '#6c757d';
        }
    };

    return (
        <div style={{
            background: '#252526',
            border: '1px solid #3c3c3c',
            borderRadius: '8px',
            padding: '15px',
            marginBottom: '15px',
            color: '#d4d4d4'
        }}>
            {/* Header */}
            <div style={{ marginBottom: '15px' }}>
                <h3 style={{ margin: '0 0 5px 0', fontSize: '16px', fontWeight: 'bold' }}>
                    {plan.intent}
                </h3>
                <div style={{ fontSize: '12px', color: '#858585' }}>
                    {progress.completed} of {progress.total} steps complete
                </div>
            </div>

            {/* Progress Bar */}
            <div style={{
                width: '100%',
                height: '8px',
                background: '#1e1e1e',
                borderRadius: '4px',
                overflow: 'hidden',
                marginBottom: '15px'
            }}>
                <div style={{
                    width: `${completionPercentage}%`,
                    height: '100%',
                    background: '#007bff',
                    transition: 'width 0.3s ease'
                }} />
            </div>

            {/* Steps List */}
            <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                {progress.steps.map((stepProgress, idx) => {
                    const stepPlan = plan.steps[idx];
                    const isActive = progress.current === stepProgress.id;

                    return (
                        <div
                            key={stepProgress.id}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                padding: '8px',
                                background: isActive ? '#2a2d2e' : 'transparent',
                                borderLeft: isActive ? '3px solid #007bff' : '3px solid transparent',
                                marginBottom: '5px',
                                borderRadius: '4px'
                            }}
                        >
                            {/* Icon */}
                            <span style={{
                                fontSize: '16px',
                                marginRight: '10px',
                                color: getStepColor(stepProgress.status),
                                minWidth: '20px'
                            }}>
                                {getStepIcon(stepProgress.status)}
                            </span>

                            {/* Step Info */}
                            <div style={{ flex: 1 }}>
                                <div style={{ fontSize: '13px', fontWeight: isActive ? 'bold' : 'normal' }}>
                                    {stepPlan.description}
                                </div>
                                <div style={{ fontSize: '11px', color: '#858585', marginTop: '2px' }}>
                                    {stepPlan.type} · {stepPlan.target}
                                </div>
                                {stepProgress.error && (
                                    <div style={{ fontSize: '11px', color: '#dc3545', marginTop: '4px' }}>
                                        Error: {stepProgress.error}
                                    </div>
                                )}
                            </div>

                            {/* Duration */}
                            {stepProgress.completedAt && stepProgress.startedAt && (
                                <div style={{ fontSize: '11px', color: '#858585' }}>
                                    {Math.round((stepProgress.completedAt - stepProgress.startedAt) / 1000)}s
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Actions */}
            <div style={{
                marginTop: '15px',
                paddingTop: '15px',
                borderTop: '1px solid #3c3c3c',
                display: 'flex',
                gap: '10px'
            }}>
                {task.status === 'running' && (
                    <button
                        onClick={onPause}
                        style={{
                            background: '#6c757d',
                            color: 'white',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px'
                        }}
                    >
                        Pause
                    </button>
                )}
                {task.status === 'paused' && (
                    <button
                        onClick={onResume}
                        style={{
                            background: '#28a745',
                            color: 'white',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px'
                        }}
                    >
                        Resume
                    </button>
                )}
                <button
                    onClick={onCancel}
                    style={{
                        background: '#dc3545',
                        color: 'white',
                        border: 'none',
                        padding: '6px 12px',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        fontSize: '12px'
                    }}
                >
                    Cancel
                </button>
            </div>
        </div>
    );
}

export default AgentProgress;
