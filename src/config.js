const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_CONFIG = {
    searchPaths: [
        './skills',
        './.skills',
        './agent-skills',
        '~/.global-skills'
    ],
    frameworks: {
        opencode: true,
        qoder: true,
        cursor: true,
        claudecode: true,
        antigravity: true
    },
    resolution: {
        // We prefer symlink/junction as the elegant default sync mechanism.
        // On Windows, directory junctions do not require Developer Mode by default.
        symlinkMode: true,
        conflictStrategy: 'newest' // 'newest' | 'first'
    }
};

function copyWithDefaults(src, defaults) {
    if (!src) return { ...defaults };
    const merged = { ...defaults, ...src };
    merged.frameworks = { ...defaults.frameworks, ...(src.frameworks || {}) };
    merged.resolution = { ...defaults.resolution, ...(src.resolution || {}) };
    // Merge searchPaths: user paths take priority, but keep global default at end
    if (src.searchPaths) {
        // Deduplicate while preserving order
        const seen = new Set();
        merged.searchPaths = [];
        for (const p of [...src.searchPaths, ...defaults.searchPaths]) {
            if (!seen.has(p)) {
                seen.add(p);
                merged.searchPaths.push(p);
            }
        }
    }
    return merged;
}

function loadConfig() {
    const possiblePaths = [
        path.join(process.cwd(), '.aiskillsrc.json'),
        path.join(process.cwd(), 'aiskills.json'),
        path.join(os.homedir(), '.aiskillsrc.json')
    ];

    let config = { ...DEFAULT_CONFIG };

    for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
            try {
                const localCfg = JSON.parse(fs.readFileSync(p, 'utf-8'));
                config = copyWithDefaults(localCfg, DEFAULT_CONFIG);
                console.log(`[Config] Loaded from ${p}`);
                break;
            } catch (err) {
                console.warn(`[Config] Failed to parse ${p}: ${err.message}`);
            }
        }
    }

    // Preserve original paths before expansion (for scope classification)
    config._originalSearchPaths = [...config.searchPaths];

    // Expand ~ to homedir in paths, and resolve relative paths against CWD
    config.searchPaths = config.searchPaths.map(p =>
        p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : path.resolve(process.cwd(), p)
    );

    return config;
}

module.exports = { loadConfig, DEFAULT_CONFIG };
