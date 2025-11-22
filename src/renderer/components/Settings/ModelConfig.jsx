import React, { useState, useEffect } from 'react';

const DEFAULT_CONFIG = {
    url: "https://kong-api.prod1.nyumc.org/opus-4.1/v2.0.0/chat/completions",
    method: "POST",
    headers: JSON.stringify({
        "Content-Type": "application/json",
        "api-key": "{{apiKey}}"
    }, null, 2),
    body: `{
  "model": "required-but-not-used",
  "messages": [
    { "role": "system", "content": {{{json system_prompt}}} },
    {{#each messages}}
      {{{json this}}}{{#unless @last}},{{/unless}}
    {{/each}}
  ]
}`,
    responsePath: "choices[0].message.content"
};

export default function ModelConfig({ onSave, initialConfig }) {
    const [config, setConfig] = useState(initialConfig || DEFAULT_CONFIG);

    const handleChange = (field, value) => {
        setConfig(prev => ({ ...prev, [field]: value }));
    };

    const handleSave = () => {
        onSave(config);
    };

    const handleReset = () => {
        if (confirm('Are you sure you want to reset to default settings?')) {
            setConfig(DEFAULT_CONFIG);
        }
    };

    return (
        <div style={{ padding: '20px', color: 'white' }}>
            <h2>Model Configuration</h2>

            <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px' }}>Endpoint URL (Handlebars supported)</label>
                <input
                    style={{ width: '100%', padding: '8px', background: '#333', color: 'white', border: '1px solid #555' }}
                    value={config.url}
                    onChange={e => handleChange('url', e.target.value)}
                />
            </div>

            <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px' }}>Method</label>
                <select
                    style={{ width: '100%', padding: '8px', background: '#333', color: 'white', border: '1px solid #555' }}
                    value={config.method}
                    onChange={e => handleChange('method', e.target.value)}
                >
                    <option value="POST">POST</option>
                    <option value="GET">GET</option>
                </select>
            </div>

            <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px' }}>Headers (JSON)</label>
                <textarea
                    style={{ width: '100%', height: '100px', padding: '8px', background: '#333', color: 'white', border: '1px solid #555', fontFamily: 'monospace' }}
                    value={config.headers}
                    onChange={e => handleChange('headers', e.target.value)}
                />
            </div>

            <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px' }}>Body Template (JSON)</label>
                <textarea
                    style={{ width: '100%', height: '200px', padding: '8px', background: '#333', color: 'white', border: '1px solid #555', fontFamily: 'monospace' }}
                    value={config.body}
                    onChange={e => handleChange('body', e.target.value)}
                />
            </div>

            <div style={{ marginBottom: '15px' }}>
                <label style={{ display: 'block', marginBottom: '5px' }}>Response Data Path (e.g. choices[0].message.content)</label>
                <input
                    style={{ width: '100%', padding: '8px', background: '#333', color: 'white', border: '1px solid #555' }}
                    value={config.responsePath}
                    onChange={e => handleChange('responsePath', e.target.value)}
                />
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
                <button
                    onClick={handleSave}
                    style={{ padding: '10px 20px', background: '#007acc', color: 'white', border: 'none', cursor: 'pointer' }}
                >
                    Save Configuration
                </button>
                <button
                    onClick={handleReset}
                    style={{ padding: '10px 20px', background: '#d9534f', color: 'white', border: 'none', cursor: 'pointer' }}
                >
                    Reset to Defaults
                </button>
            </div>
        </div>
    );
}
