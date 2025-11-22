const { makeRequest } = require('./src/lib/UniversalClient');
const assert = require('assert');

// Mock Axios to avoid actual network calls
const axios = require('axios');
axios.defaults.adapter = async (config) => {
    return {
        data: {
            mocked: true,
            receivedUrl: config.url,
            receivedHeaders: config.headers,
            receivedBody: config.data
        },
        status: 200,
        statusText: 'OK'
    };
};

async function runTests() {
    console.log("Running UniversalClient Tests...");

    const context = {
        user_prompt: "Hello AI",
        system_prompt: "Be nice",
        apiKey: "secret-key-123",
        model: "gpt-4-custom"
    };

    const config = {
        url: "https://api.kong.com/v1/{{model}}/completions",
        method: "POST",
        headers: {
            "Authorization": "Bearer {{apiKey}}",
            "X-Custom-Header": "Antigravity"
        },
        body: JSON.stringify({
            "messages": [
                { "role": "system", "content": "{{system_prompt}}" },
                { "role": "user", "content": "{{user_prompt}}" }
            ],
            "temperature": 0.7
        })
    };

    try {
        const result = await makeRequest(config, context);

        if (!result.success) {
            throw new Error(`Request failed: ${result.error}`);
        }

        const data = result.data;
        let receivedBody = data.receivedBody;
        if (typeof receivedBody === 'string') {
            receivedBody = JSON.parse(receivedBody);
        }

        console.log("DEBUG: Parsed Body:", JSON.stringify(receivedBody, null, 2));

        // Verify URL interpolation
        assert.strictEqual(data.receivedUrl, "https://api.kong.com/v1/gpt-4-custom/completions", "URL interpolation failed");
        console.log("✅ URL Interpolation passed");

        // Verify Header interpolation
        assert.strictEqual(data.receivedHeaders["Authorization"], "Bearer secret-key-123", "Header interpolation failed");
        console.log("✅ Header Interpolation passed");

        // Verify Body interpolation and JSON parsing
        assert.strictEqual(receivedBody.messages[0].content, "Be nice", "Body system prompt interpolation failed");
        assert.strictEqual(receivedBody.messages[1].content, "Hello AI", "Body user prompt interpolation failed");
        console.log("✅ Body Interpolation passed");

        console.log("🎉 All tests passed!");

    } catch (e) {
        console.error("❌ Test failed:", e);
        process.exit(1);
    }
}

runTests();
