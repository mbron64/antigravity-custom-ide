import axios from 'axios';
import * as Handlebars from 'handlebars';

export interface RequestConfig {
    url: string;
    method: string;
    headers: Record<string, string>;
    bodyTemplate: string; // JSON string or raw string
}

export interface RequestContext {
    user_prompt: string;
    system_prompt?: string;
    [key: string]: any;
}

export async function makeRequest(config: RequestConfig, context: RequestContext): Promise<any> {
    try {
        // 1. Compile URL
        const urlTemplate = Handlebars.compile(config.url);
        const url = urlTemplate(context);

        // 2. Compile Headers
        const headers: Record<string, string> = {};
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
        } catch (e) {
            data = compiledBodyString;
        }

        // 4. Make Request
        const response = await axios({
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

    } catch (error: any) {
        return {
            success: false,
            error: error.message,
            details: error.response ? error.response.data : null
        };
    }
}
