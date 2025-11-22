/**
 * CodeEditParser - Extracts code edits from LLM responses
 * 
 * Supports multiple formats:
 * 1. XML format with <code_edit> tags
 * 2. Markdown code blocks with file metadata
 * 3. Inline diff format
 */

/**
 * Parse LLM response for code edits
 * @param {string} responseText - Raw LLM response
 * @returns {Array<CodeEdit>} Array of parsed code edits
 */
function parseCodeEdits(responseText) {
    const edits = [];

    // Try XML format first
    const xmlEdits = parseXMLFormat(responseText);
    if (xmlEdits.length > 0) {
        edits.push(...xmlEdits);
    }

    // Try markdown code blocks
    const markdownEdits = parseMarkdownFormat(responseText);
    if (markdownEdits.length > 0) {
        edits.push(...markdownEdits);
    }

    return edits;
}

/**
 * Parse XML format: <code_edit file="..." operation="...">
 */
function parseXMLFormat(text) {
    const edits = [];
    const xmlRegex = /<code_edit\s+file="([^"]+)"\s+operation="([^"]+)">([\s\S]*?)<\/code_edit>/g;

    let match;
    while ((match = xmlRegex.exec(text)) !== null) {
        const [, filepath, operation, content] = match;

        let originalCode = '';
        let newCode = '';

        // Extract original and new code sections
        const originalMatch = content.match(/<original_lines[^>]*>([\s\S]*?)<\/original_lines>/);
        const newMatch = content.match(/<new_code>([\s\S]*?)<\/new_code>/);

        if (originalMatch) originalCode = originalMatch[1].trim();
        if (newMatch) newCode = newMatch[1].trim();

        edits.push({
            type: 'xml',
            filepath,
            operation,
            originalCode,
            newCode,
            rawMatch: match[0]
        });
    }

    return edits;
}

/**
 * Parse markdown code blocks with file annotations
 * Format: ```language file:path/to/file.js
 */
function parseMarkdownFormat(text) {
    const edits = [];
    const codeBlockRegex = /```(\w+)\s+file:([^\n]+)\n([\s\S]*?)```/g;

    let match;
    while ((match = codeBlockRegex.exec(text)) !== null) {
        const [, language, filepath, code] = match;

        edits.push({
            type: 'markdown',
            filepath: filepath.trim(),
            operation: 'replace',
            language,
            newCode: code.trim(),
            rawMatch: match[0]
        });
    }

    return edits;
}

/**
 * Validate a code edit before applying
 * @param {CodeEdit} edit 
 * @returns {{valid: boolean, error?: string}}
 */
function validateEdit(edit) {
    if (!edit.filepath) {
        return { valid: false, error: 'Missing filepath' };
    }

    if (edit.operation === 'replace' && !edit.newCode) {
        return { valid: false, error: 'Missing new code for replace operation' };
    }

    if (edit.operation === 'create' && !edit.newCode) {
        return { valid: false, error: 'Missing code for create operation' };
    }

    // Check for dangerous patterns
    const dangerousPatterns = [
        /rm\s+-rf/,
        /sudo/,
        /eval\(/,
    ];

    for (const pattern of dangerousPatterns) {
        if (pattern.test(edit.newCode)) {
            return { valid: false, error: 'Potentially dangerous code detected' };
        }
    }

    return { valid: true };
}

module.exports = {
    parseCodeEdits,
    validateEdit
};
