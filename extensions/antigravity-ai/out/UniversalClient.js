"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeRequest = makeRequest;
const axios_1 = require("axios");
const Handlebars = require("handlebars");
async function makeRequest(config, context) {
    try {
        // 1. Compile URL
        const urlTemplate = Handlebars.compile(config.url);
        const url = urlTemplate(context);
        // 2. Compile Headers
        const headers = {};
        for (const [key, value] of Object.entries(config.headers || {})) {
            const headerTemplate = Handlebars.compile(value);
            headers[key] = headerTemplate(context);
        }
        // 3. Compile Body
        // Treat body as a raw string template first
        const bodyTemplate = Handlebars.compile(config.bodyTemplate);
        const compiledBodyString = bodyTemplate(context);
        let data;
        try {
            data = JSON.parse(compiledBodyString);
        }
        catch (e) {
            data = compiledBodyString;
        }
        // 4. Make Request
        const response = await (0, axios_1.default)({
            method: config.method || 'POST',
            url,
            headers,
            data
        });
        return {
            success: true,
            data: response.data,
            status: response.status
        };
    }
    catch (error) {
        return {
            success: false,
            error: error.message,
            details: error.response ? error.response.data : null
        };
    }
}
//# sourceMappingURL=UniversalClient.js.map