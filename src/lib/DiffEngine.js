/**
 * DiffEngine - Calculate and format code diffs
 * 
 * Provides line-by-line diff calculation and patch generation
 */

/**
 * Compute line-level diff between two texts
 * @param {string} oldText 
 * @param {string} newText 
 * @returns {Array<DiffLine>} Array of diff lines with type and content
 */
function computeLineDiff(oldText, newText) {
    const oldLines = oldText.split('\n');
    const newLines = newText.split('\n');

    const diff = [];
    const lcs = longestCommonSubsequence(oldLines, newLines);

    let oldIndex = 0;
    let newIndex = 0;
    let lcsIndex = 0;

    while (oldIndex < oldLines.length || newIndex < newLines.length) {
        if (lcsIndex < lcs.length &&
            oldIndex < oldLines.length &&
            oldLines[oldIndex] === lcs[lcsIndex]) {
            // Common line
            diff.push({
                type: 'same',
                content: oldLines[oldIndex],
                oldLineNum: oldIndex + 1,
                newLineNum: newIndex + 1
            });
            oldIndex++;
            newIndex++;
            lcsIndex++;
        } else if (newIndex < newLines.length &&
            (lcsIndex >= lcs.length || newLines[newIndex] !== lcs[lcsIndex])) {
            // Added line
            diff.push({
                type: 'add',
                content: newLines[newIndex],
                newLineNum: newIndex + 1
            });
            newIndex++;
        } else {
            // Removed line
            diff.push({
                type: 'remove',
                content: oldLines[oldIndex],
                oldLineNum: oldIndex + 1
            });
            oldIndex++;
        }
    }

    return diff;
}

/**
 * Longest Common Subsequence algorithm for diff
 */
function longestCommonSubsequence(arr1, arr2) {
    const m = arr1.length;
    const n = arr2.length;
    const dp = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            if (arr1[i - 1] === arr2[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
    }

    // Backtrack to find LCS
    const lcs = [];
    let i = m, j = n;
    while (i > 0 && j > 0) {
        if (arr1[i - 1] === arr2[j - 1]) {
            lcs.unshift(arr1[i - 1]);
            i--;
            j--;
        } else if (dp[i - 1][j] > dp[i][j - 1]) {
            i--;
        } else {
            j--;
        }
    }

    return lcs;
}

/**
 * Generate a unified diff string
 * @param {Array<DiffLine>} diff 
 * @param {string} filepath 
 * @returns {string} Unified diff format
 */
function generateUnifiedDiff(diff, filepath) {
    let result = `--- ${filepath}\n+++ ${filepath}\n`;

    for (const line of diff) {
        if (line.type === 'add') {
            result += `+${line.content}\n`;
        } else if (line.type === 'remove') {
            result += `-${line.content}\n`;
        } else {
            result += ` ${line.content}\n`;
        }
    }

    return result;
}

/**
 * Apply a diff to original text to get new text
 * @param {string} original 
 * @param {Array<DiffLine>} diff 
 * @returns {string} Modified text
 */
function applyPatch(original, diff) {
    const result = [];

    for (const line of diff) {
        if (line.type === 'add' || line.type === 'same') {
            result.push(line.content);
        }
        // Skip removed lines
    }

    return result.join('\n');
}

/**
 * Invert a diff to create an undo patch
 * @param {Array<DiffLine>} diff 
 * @returns {Array<DiffLine>} Inverted diff
 */
function invertPatch(diff) {
    return diff.map(line => {
        if (line.type === 'add') {
            return { ...line, type: 'remove' };
        } else if (line.type === 'remove') {
            return { ...line, type: 'add' };
        }
        return line;
    });
}

/**
 * Get diff statistics
 * @param {Array<DiffLine>} diff 
 * @returns {{additions: number, deletions: number, changes: number}}
 */
function getDiffStats(diff) {
    const stats = {
        additions: 0,
        deletions: 0,
        changes: 0
    };

    for (const line of diff) {
        if (line.type === 'add') stats.additions++;
        if (line.type === 'remove') stats.deletions++;
    }

    stats.changes = stats.additions + stats.deletions;
    return stats;
}

module.exports = {
    computeLineDiff,
    generateUnifiedDiff,
    applyPatch,
    invertPatch,
    getDiffStats
};
