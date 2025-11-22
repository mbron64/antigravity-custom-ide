"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const UniversalClient_1 = require("./src/UniversalClient");
const assert = require("assert");
// Mock Axios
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
    console.log("Running Extension UniversalClient Tests...");
    const context = {
        user_prompt: "Hello VS Code",
        system_prompt: "Be efficient"
    };
    const config = {
        url: "https://api.kong.com/v1/chat",
        method: "POST",
        headers: {
            "Authorization": "Bearer test-token"
        },
        bodyTemplate: JSON.stringify({
            "messages": [
                { "role": "system", "content": "{{system_prompt}}" },
                { "role": "user", "content": "{{user_prompt}}" }
            ]
        })
    };
    try {
        const result = await (0, UniversalClient_1.makeRequest)(config, context);
        if (!result.success) {
            throw new Error(`Request failed: ${result.error}`);
        }
        const data = result.data;
        let receivedBody = data.receivedBody;
        if (typeof receivedBody === 'string') {
            receivedBody = JSON.parse(receivedBody);
        }
        assert.strictEqual(receivedBody.messages[1].content, "Hello VS Code");
        console.log("✅ Body Interpolation passed");
        console.log("🎉 Extension Logic Verified!");
    }
    catch (e) {
        console.error("❌ Test failed:", e);
        process.exit(1);
    }
}
runTests();
//# sourceMappingURL=test-extension.js.map