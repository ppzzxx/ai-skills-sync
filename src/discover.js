const fs = require('fs');
const path = require('path');
const os = require('os');
const { parseSkillMetadata } = require('./parser');

/**
 * Determine if a search path is "global" or "project-local".
 * Global paths: absolute paths or paths starting with ~ (user home)
 * Project paths: relative paths like ./skills, ./agent-skills
 */
function classifyPath(originalPath, expandedPath) {
    // If the original config path started with ~ or was absolute, it's global
    if (originalPath.startsWith('~') || path.isAbsolute(originalPath)) {
        return 'global';
    }
    return 'project';
}

function discoverSkills(config) {
    const globalSkills = new Map();
    const projectSkills = new Map();

    // We need the original (unexpanded) paths to classify scope
    // config._originalSearchPaths is set by config.js before expansion
    const originalPaths = config._originalSearchPaths || config.searchPaths;

    for (let i = 0; i < config.searchPaths.length; i++) {
        const searchPath = config.searchPaths[i];
        const originalPath = originalPaths[i] || searchPath;

        if (!fs.existsSync(searchPath)) continue;

        const scope = classifyPath(originalPath, searchPath);
        const targetMap = scope === 'global' ? globalSkills : projectSkills;

        console.log(`[Discover] Scanning (${scope}): ${searchPath}`);
        const items = fs.readdirSync(searchPath);

        for (const item of items) {
            if (item.startsWith('.')) continue;

            const itemPath = path.join(searchPath, item);
            if (fs.statSync(itemPath).isDirectory()) {
                const metadata = parseSkillMetadata(itemPath);
                metadata.scope = scope; // Tag with scope

                // Conflict Resolution within same scope
                if (targetMap.has(metadata.id)) {
                    const existing = targetMap.get(metadata.id);
                    if (config.resolution && config.resolution.conflictStrategy === 'newest') {
                        const existingTime = fs.statSync(existing.path).mtimeMs;
                        const newTime = fs.statSync(itemPath).mtimeMs;
                        if (newTime > existingTime) {
                            targetMap.set(metadata.id, metadata);
                        }
                    }
                } else {
                    targetMap.set(metadata.id, metadata);
                }
            }
        }
    }

    return {
        global: Array.from(globalSkills.values()),
        project: Array.from(projectSkills.values()),
        all: [...globalSkills.values(), ...projectSkills.values()]
    };
}

module.exports = { discoverSkills };
