import React from 'react';

/**
 * DiffPreview Component
 * Shows side-by-side or unified diff view for code changes
 */
function DiffPreview({ original, modified, filename, onAccept, onReject, language = 'javascript' }) {
    const [viewMode, setViewMode] = React.useState('unified'); // 'unified' or 'split'

    // Calculate diff using our DiffEngine (will be imported when integrated)
    const diff = React.useMemo(() => {
        if (!original || !modified) return [];

        const oldLines = original.split('\n');
        const newLines = modified.split('\n');

        // Simple line-by-line comparison for now
        const result = [];
        const maxLines = Math.max(oldLines.length, newLines.length);

        for (let i = 0; i < maxLines; i++) {
            const oldLine = oldLines[i];
            const newLine = newLines[i];

            if (oldLine === newLine) {
                result.push({ type: 'same', content: oldLine, lineNum: i + 1 });
            } else if (oldLine && newLine) {
                result.push({ type: 'remove', content: oldLine, lineNum: i + 1 });
                result.push({ type: 'add', content: newLine, lineNum: i + 1 });
            } else if (oldLine) {
                result.push({ type: 'remove', content: oldLine, lineNum: i + 1 });
            } else {
                result.push({ type: 'add', content: newLine, lineNum: i + 1 });
            }
        }

        return result;
    }, [original, modified]);

    const stats = React.useMemo(() => {
        const additions = diff.filter(d => d.type === 'add').length;
        const deletions = diff.filter(d => d.type === 'remove').length;
        return { additions, deletions };
    }, [diff]);

    const renderUnifiedDiff = () => {
        return (
            <div style={{
                fontFamily: 'monospace',
                fontSize: '12px',
                overflowX: 'auto',
                background: '#1e1e1e',
                color: '#d4d4d4'
            }}>
                {diff.map((line, idx) => (
                    <div
                        key={idx}
                        style={{
                            display: 'flex',
                            background: line.type === 'add' ? '#00330011' :
                                line.type === 'remove' ? '#33000011' :
                                    'transparent',
                            borderLeft: line.type === 'add' ? '3px solid #28a745' :
                                line.type === 'remove' ? '3px solid #d73a49' :
                                    '3px solid transparent',
                            padding: '2px 0'
                        }}
                    >
                        <span style={{
                            width: '40px',
                            textAlign: 'right',
                            paddingRight: '10px',
                            color: '#858585',
                            userSelect: 'none'
                        }}>
                            {line.lineNum}
                        </span>
                        <span style={{
                            width: '20px',
                            color: line.type === 'add' ? '#28a745' :
                                line.type === 'remove' ? '#d73a49' :
                                    'transparent',
                            fontWeight: 'bold'
                        }}>
                            {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                        </span>
                        <span style={{ flex: 1, paddingRight: '10px', whiteSpace: 'pre' }}>
                            {line.content || ' '}
                        </span>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
        }}>
            <div style={{
                background: '#252526',
                borderRadius: '8px',
                width: '90%',
                maxWidth: '1200px',
                maxHeight: '90vh',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
            }}>
                {/* Header */}
                <div style={{
                    padding: '15px 20px',
                    borderBottom: '1px solid #3c3c3c',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                }}>
                    <div>
                        <h3 style={{ margin: 0, color: 'white', fontSize: '16px' }}>
                            Proposed Changes to {filename}
                        </h3>
                        <div style={{
                            marginTop: '5px',
                            fontSize: '12px',
                            color: '#858585'
                        }}>
                            <span style={{ color: '#28a745' }}>+{stats.additions} additions</span>
                            {' · '}
                            <span style={{ color: '#d73a49' }}>-{stats.deletions} deletions</span>
                        </div>
                    </div>
                    <div>
                        <button
                            onClick={() => setViewMode(viewMode === 'unified' ? 'split' : 'unified')}
                            style={{
                                background: '#3c3c3c',
                                color: 'white',
                                border: 'none',
                                padding: '5px 10px',
                                cursor: 'pointer',
                                borderRadius: '4px',
                                marginRight: '10px'
                            }}
                        >
                            {viewMode === 'unified' ? 'Split View' : 'Unified View'}
                        </button>
                    </div>
                </div>

                {/* Diff Content */}
                <div style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '10px'
                }}>
                    {renderUnifiedDiff()}
                </div>

                {/* Actions */}
                <div style={{
                    padding: '15px 20px',
                    borderTop: '1px solid #3c3c3c',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '10px'
                }}>
                    <button
                        onClick={onReject}
                        style={{
                            background: '#3c3c3c',
                            color: 'white',
                            border: 'none',
                            padding: '8px 16px',
                            cursor: 'pointer',
                            borderRadius: '4px'
                        }}
                    >
                        Reject
                    </button>
                    <button
                        onClick={onAccept}
                        style={{
                            background: '#28a745',
                            color: 'white',
                            border: 'none',
                            padding: '8px 16px',
                            cursor: 'pointer',
                            borderRadius: '4px',
                            fontWeight: 'bold'
                        }}
                    >
                        Accept & Apply
                    </button>
                </div>
            </div>
        </div>
    );
}

export default DiffPreview;
