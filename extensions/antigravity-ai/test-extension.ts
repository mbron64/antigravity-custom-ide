import { makeRequest } from './src/UniversalClient';
import * as assert from 'assert';

// Mock Axios
const axios = require('axios');
axios.defaults.adapter = async (config: any) => {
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
    console.log("Running Extension UniversalClient Tests...");

    const context = {
        user_prompt: "Pick a random number",
        system_prompt: "Be efficient",
        apiKey: "test-kong-key"
    };

    const config = {
        url: "https://kong-api.prod1.nyumc.org/opus-4.1/v2.0.0/chat/completions",
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "api-key": "{{apiKey}}"
        },
        bodyTemplate: JSON.stringify({
            "model": "required-but-not-used",
            "messages": [
                { "role": "system", "content": "{{system_prompt}}" },
                { "role": "user", "content": "{{user_prompt}}" }
            ]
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

        assert.strictEqual(receivedBody.messages[1].content, "Pick a random number");
        assert.strictEqual(data.receivedHeaders['api-key'], "test-kong-key");
        console.log("✅ Body Interpolation passed");
        console.log("✅ API Key Header Interpolation passed");
        console.log("🎉 Extension Logic Verified for Kong API!");

    } catch (e) {
        console.error("❌ Test failed:", e);
        process.exit(1);
    }
}

runTests();
