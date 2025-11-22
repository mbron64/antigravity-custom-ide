const axios = require('axios');
const Handlebars = require('handlebars');

Handlebars.registerHelper('json', function (context) {
    return JSON.stringify(context);
});

/**
 * Request Queue to ensure sequential execution of LLM calls
 * Prevents concurrency-based rate limiting
 */
class RequestQueue {
    constructor() {
        this.queue = [];
        this.processing = false;
    }

    async add(fn) {
        return new Promise((resolve, reject) => {
            this.queue.push({ fn, resolve, reject });
            this.process();
        });
    }

    async process() {
        if (this.processing || this.queue.length === 0) return;

        this.processing = true;
        const { fn, resolve, reject } = this.queue.shift();

        try {
            const result = await fn();
            resolve(result);
        } catch (error) {
            reject(error);
        } finally {
            this.processing = false;
            // Small delay between requests to be safe (increased to 3s for strict rate limits)
            setTimeout(() => this.process(), 3000);
        }
    }
}

const requestQueue = new RequestQueue();

/**
 * Universal LLM Client
 * Handles URL, header, and body templating with Handlebars
 */
async function makeRequest(config, context) {
    // Wrap the actual request logic in the queue
    return requestQueue.add(async () => {
        return await _executeRequest(config, context);
    });
}

async function _executeRequest(config, context) {
    try {
        // 1. Compile URL
        const urlTemplate = Handlebars.compile(config.url);
        const url = urlTemplate(context);

        // 2. Compile Headers
        let headersObj = config.headers;

        // If headers is a string, parse it first
        if (typeof headersObj === 'string') {
            try {
                headersObj = JSON.parse(headersObj);
            } catch (e) {
                console.error('Failed to parse headers JSON:', e.message);
                headersObj = {};
            }
        }

        // Ensure headersObj is actually an object
        if (!headersObj || typeof headersObj !== 'object' || Array.isArray(headersObj)) {
            headersObj = {};
        }

        const headers = {};
        for (const [key, value] of Object.entries(headersObj)) {
            const headerTemplate = Handlebars.compile(String(value));
            headers[key] = headerTemplate(context);
        }

        // Log masked headers for debugging
        const maskedHeaders = { ...headers };
        if (maskedHeaders['api-key']) {
            maskedHeaders['api-key'] = maskedHeaders['api-key'].substring(0, 5) + '...';
        }
        console.log('UniversalClient Headers:', maskedHeaders);

        // 3. Compile Body
        let bodyString = "";
        if (typeof config.body === 'string') {
            bodyString = config.body;
        } else {
            bodyString = JSON.stringify(config.body);
        }

        const bodyTemplate = Handlebars.compile(bodyString);
        const compiledBodyString = bodyTemplate(context);

        // Parse back to JSON if possible, or send as string
        let data;
        try {
            data = JSON.parse(compiledBodyString);
        } catch (e) {
            console.warn("UniversalClient: Failed to parse compiled body as JSON. Sending as string.", e.message);
            data = compiledBodyString;
        }

        // 4. Make Request with Retry Logic
        const maxRetries = 10;
        let attempt = 0;

        while (attempt < maxRetries) {
            try {
                console.log(`UniversalClient Request (Attempt ${attempt + 1}/${maxRetries}):`, {
                    url,
                    method: config.method || 'POST',
                    headers: Object.keys(headers),
                    dataLength: data ? JSON.stringify(data).length : 0
                });

                const response = await axios({
                    method: config.method || 'POST',
                    url,
                    headers,
                    data,
                    timeout: 600000 // 10 minutes
                });

                return {
                    success: true,
                    data: response.data,
                    status: response.status
                };
            } catch (error) {
                // Check for 429 (Rate Limit) or 5xx (Server Error)
                const status = error.response ? error.response.status : 0;
                const isRateLimit = status === 429;
                const isServerError = status >= 500;

                if ((isRateLimit || isServerError) && attempt < maxRetries - 1) {
                    // Exponential backoff: 5s, 10s, 20s, 40s... capped at 60s
                    let baseDelay = isRateLimit ? 5000 : 2000;
                    let delay = Math.min(baseDelay * Math.pow(2, attempt), 60000);

                    console.warn(`Request failed with ${status}. Retrying in ${delay}ms... (Attempt ${attempt + 1}/${maxRetries})`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    attempt++;
                    continue;
                }

                throw error;
            }
        }

    } catch (error) {
        return {
            success: false,
            error: error.message,
            details: error.response ? error.response.data : null
        };
    }
}

module.exports = { makeRequest };
