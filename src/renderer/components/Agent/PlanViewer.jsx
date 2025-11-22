import React, { useState } from 'react';

/**
 * PlanViewer - Display and edit auto-generated plans before execution
 */
function PlanViewer({ plan, onApprove, onReject, onEdit }) {
    const [editMode, setEditMode] = useState(false);
    const [editedPlan, setEditedPlan] = useState(plan);
    const [isSubmitting, setIsSubmitting] = useState(false);

    if (!plan) return null;

    const handleStepEdit = (stepId, field, value) => {
        setEditedPlan(prev => ({
            ...prev,
            steps: prev.steps.map(s =>
                s.id === stepId ? { ...s, [field]: value } : s
            )
        }));
    };

    const handleApprove = () => {
        if (isSubmitting) return;
        setIsSubmitting(true);
        onApprove(editMode ? editedPlan : plan);
    };

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 2000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
        }}>
            <div style={{
                background: '#252526',
                borderRadius: '8px',
                width: '90%',
                maxWidth: '800px',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
            }}>
                {/* Header */}
                <div style={{
                    padding: '20px',
                    borderBottom: '1px solid #3c3c3c'
                }}>
                    <h2 style={{ margin: 0, color: 'white', fontSize: '18px' }}>
                        Implementation Plan
                    </h2>
                    <div style={{ marginTop: '8px', fontSize: '14px', color: '#d4d4d4' }}>
                        {plan.intent}
                    </div>
                    <div style={{ marginTop: '5px', fontSize: '12px', color: '#858585' }}>
                        {plan.totalSteps} steps · Est. {Math.round(plan.estimatedDuration / 60)} min
                    </div>
                </div>

                {/* Steps */}
                <div style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '20px'
                }}>
                    {plan.steps.map((step, idx) => (
                        <div
                            key={step.id}
                            style={{
                                background: '#1e1e1e',
                                padding: '15px',
                                borderRadius: '6px',
                                marginBottom: '12px',
                                border: '1px solid #3c3c3c'
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'start', marginBottom: '10px' }}>
                                <div style={{
                                    background: '#007bff',
                                    color: 'white',
                                    width: '24px',
                                    height: '24px',
                                    borderRadius: '50%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '12px',
                                    fontWeight: 'bold',
                                    marginRight: '12px',
                                    flexShrink: 0
                                }}>
                                    {idx + 1}
                                </div>
                                <div style={{ flex: 1 }}>
                                    {editMode ? (
                                        <input
                                            type="text"
                                            value={editedPlan.steps[idx].description}
                                            onChange={(e) => handleStepEdit(step.id, 'description', e.target.value)}
                                            style={{
                                                width: '100%',
                                                background: '#2a2d2e',
                                                border: '1px solid #3c3c3c',
                                                color: 'white',
                                                padding: '6px',
                                                borderRadius: '4px',
                                                fontSize: '14px'
                                            }}
                                        />
                                    ) : (
                                        <div style={{ color: '#d4d4d4', fontSize: '14px', fontWeight: '500' }}>
                                            {step.description}
                                        </div>
                                    )}
                                    <div style={{
                                        marginTop: '8px',
                                        fontSize: '12px',
                                        color: '#858585',
                                        display: 'flex',
                                        gap: '15px',
                                        flexWrap: 'wrap'
                                    }}>
                                        <span>📁 {step.target}</span>
                                        <span>🔧 {step.type}</span>
                                        <span>⚡ {step.estimatedComplexity}</span>
                                        {step.dependencies.length > 0 && (
                                            <span>🔗 Depends on: {step.dependencies.join(', ')}</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Actions */}
                <div style={{
                    padding: '20px',
                    borderTop: '1px solid #3c3c3c',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                }}>
                    <button
                        onClick={() => setEditMode(!editMode)}
                        style={{
                            background: '#6c757d',
                            color: 'white',
                            border: 'none',
                            padding: '8px 16px',
                            borderRadius: '4px',
                            cursor: 'pointer'
                        }}
                    >
                        {editMode ? 'Cancel Edit' : 'Edit Plan'}
                    </button>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <button
                            onClick={onReject}
                            style={{
                                background: '#3c3c3c',
                                color: 'white',
                                border: 'none',
                                padding: '8px 16px',
                                borderRadius: '4px',
                                cursor: 'pointer'
                            }}
                        >
                            Reject
                        </button>
                        <button
                            onClick={() => {
                                if (!editMode) {
                                    handleApprove();
                                }
                            }}
                            disabled={editMode}
                            style={{
                                background: editMode ? '#3c3c3c' : '#28a745',
                                color: 'white',
                                border: 'none',
                                padding: '8px 16px',
                                borderRadius: '4px',
                                cursor: editMode ? 'not-allowed' : 'pointer',
                                fontWeight: 'bold',
                                opacity: editMode ? 0.5 : 1
                            }}
                        >
                            Approve & Execute
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default PlanViewer;
