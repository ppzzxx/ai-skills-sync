#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { loadConfig } = require('../src/config');
const { discoverSkills } = require('../src/discover');

// Import all adapters
const OpenCodeAdapter = require('../src/adapters/opencode');
const QoderAdapter = require('../src/adapters/qoder');
const CursorAdapter = require('../src/adapters/cursor');
const ClaudeCodeAdapter = require('../src/adapters/claudecode');
const AntigravityAdapter = require('../src/adapters/antigravity');

function createAdapters(config) {
    return [
        new OpenCodeAdapter(config),
        new QoderAdapter(config),
        new CursorAdapter(config),
        new ClaudeCodeAdapter(config),
        new AntigravityAdapter(config)
    ];
}

/**
 * Phase 1: Collect native skills FROM all enabled frameworks.
 * Each adapter scans its own framework directories and returns any
 * user-installed skills (skipping aisync-managed ones to avoid loops).
 */
function collectFromFrameworks(adapters, config) {
    const collectedGlobal = new Map();
    const collectedProject = new Map();

    console.log('📥 Phase 1: Collecting native skills from all frameworks...\n');

    for (const adapter of adapters) {
        if (config.frameworks && config.frameworks[adapter.id] === false) continue;

        try {
            const skills = adapter.collect();
            for (const skill of skills) {
                const targetMap = skill.scope === 'global' ? collectedGlobal : collectedProject;

                // Dedup: keep first found (or newest based on strategy)
                if (!targetMap.has(skill.id)) {
                    targetMap.set(skill.id, skill);
                } else if (config.resolution && config.resolution.conflictStrategy === 'newest') {
                    const existing = targetMap.get(skill.id);
                    try {
                        const existingTime = fs.statSync(existing.path).mtimeMs;
                        const newTime = fs.statSync(skill.path).mtimeMs;
                        if (newTime > existingTime) {
                            targetMap.set(skill.id, skill);
                        }
                    } catch (err) {
                        // Keep existing on error
                    }
                }
            }
        } catch (err) {
            console.error(`[${adapter.name}] ⚠️ Collection failed: ${err.message}`);
        }
    }

    const globalSkills = Array.from(collectedGlobal.values());
    const projectSkills = Array.from(collectedProject.values());

    if (globalSkills.length > 0 || projectSkills.length > 0) {
        console.log(`\n📊 Collected ${globalSkills.length} global + ${projectSkills.length} project native skills from frameworks`);
    } else {
        console.log('   (No native framework skills found to collect)');
    }

    return { global: globalSkills, project: projectSkills };
}

/**
 * Merge two skill sets. The "override" set takes priority during conflicts.
 */
function mergeSkillSets(base, override, strategy) {
    const globalMap = new Map();
    const projectMap = new Map();

    // First load base skills
    for (const skill of base.global) globalMap.set(skill.id, skill);
    for (const skill of base.project) projectMap.set(skill.id, skill);

    // Override/merge with higher-priority set
    for (const skill of override.global) {
        if (!globalMap.has(skill.id)) {
            globalMap.set(skill.id, skill);
        } else if (strategy === 'newest') {
            try {
                const existingTime = fs.statSync(globalMap.get(skill.id).path).mtimeMs;
                const newTime = fs.statSync(skill.path).mtimeMs;
                if (newTime > existingTime) {
                    globalMap.set(skill.id, skill);
                }
            } catch (err) { /* keep existing */ }
        }
    }

    for (const skill of override.project) {
        if (!projectMap.has(skill.id)) {
            projectMap.set(skill.id, skill);
        } else if (strategy === 'newest') {
            try {
                const existingTime = fs.statSync(projectMap.get(skill.id).path).mtimeMs;
                const newTime = fs.statSync(skill.path).mtimeMs;
                if (newTime > existingTime) {
                    projectMap.set(skill.id, skill);
                }
            } catch (err) { /* keep existing */ }
        }
    }

    const global = Array.from(globalMap.values());
    const project = Array.from(projectMap.values());

    return {
        global,
        project,
        all: [...global, ...project]
    };
}

/**
 * Centralize framework-collected skills into ~/.global-skills/ (the "Hub").
 * Only copies skills that were collected FROM frameworks (have sourceFramework tag).
 * Skills that already originate from searchPaths are skipped (they're already there).
 */
function centralizeSkills(globalSkills, hubDir) {
    if (!fs.existsSync(hubDir)) {
        fs.mkdirSync(hubDir, { recursive: true });
    }

    let count = 0;
    for (const skill of globalSkills) {
        // Only centralize skills that came from framework collection
        if (!skill.sourceFramework) continue;

        const dest = path.join(hubDir, skill.id);

        // If already exists in hub, skip (don't overwrite user's manual entries)
        if (fs.existsSync(dest)) {
            const lstat = fs.lstatSync(dest);
            // Only skip if it's a real directory (not one we might have created)
            if (!lstat.isSymbolicLink()) continue;
        }

        // Create symlink/junction to original source for efficiency
        try {
            if (fs.existsSync(dest)) {
                fs.rmSync(dest, { recursive: true, force: true });
            }
            const linkType = process.platform === 'win32' ? 'junction' : 'dir';
            fs.symlinkSync(skill.path, dest, linkType);
            count++;
        } catch (err) {
            // Fallback: copy the directory
            try {
                const BaseAdapter = require('../src/adapters/base-adapter');
                const helper = new BaseAdapter({});
                helper.copyDirRecursive(skill.path, dest);
                count++;
            } catch (copyErr) {
                console.warn(`  ⚠️ Could not centralize ${skill.id}: ${copyErr.message}`);
            }
        }
    }

    return count;
}

async function main() {
    const args = process.argv.slice(2);
    const command = args[0] || 'help';

    const config = loadConfig();

    switch (command) {
        case 'scan':
        case 'discover': {
            console.log('🔍 Scanning for AI skills...\n');

            const adapters = createAdapters(config);
            const collectedSkills = collectFromFrameworks(adapters, config);
            const searchPathSkills = discoverSkills(config);
            const strategy = (config.resolution && config.resolution.conflictStrategy) || 'newest';
            const merged = mergeSkillSets(collectedSkills, searchPathSkills, strategy);

            console.log(`\n✅ Found ${merged.all.length} total skills (${merged.global.length} global, ${merged.project.length} project):`);
            merged.global.forEach(s => {
                const source = s.sourceFramework ? ` [from ${s.sourceFramework}]` : '';
                console.log(`  🌍 ${s.name} (${s.id})${source}`);
            });
            merged.project.forEach(s => {
                const source = s.sourceFramework ? ` [from ${s.sourceFramework}]` : '';
                console.log(`  📁 ${s.name} (${s.id})${source}`);
            });
            break;
        }

        case 'sync':
        case 'link': {
            console.log('🔄 Syncing AI skills across frameworks...\n');

            const adapters = createAdapters(config);

            // Phase 1: Collect native skills FROM all frameworks
            const collectedSkills = collectFromFrameworks(adapters, config);

            // Phase 2: Discover skills from searchPaths (global-skills, ./skills, etc.)
            console.log('\n📂 Phase 2: Scanning configured searchPaths...\n');
            const searchPathSkills = discoverSkills(config);

            // Phase 3: Merge — searchPaths skills take priority (user's explicit config)
            const strategy = (config.resolution && config.resolution.conflictStrategy) || 'newest';
            const mergedSkills = mergeSkillSets(collectedSkills, searchPathSkills, strategy);

            if (mergedSkills.all.length === 0) {
                console.log('\n⚠️ No skills found anywhere. Make sure your searchPaths are configured correctly.');
                console.log('   Try: aisync init');
                break;
            }

            // Phase 3.5: Centralize — copy all collected framework-native skills to ~/.global-skills/
            // This creates a single Source of Truth directory where users can browse everything
            const os = require('os');
            const globalHub = path.join(os.homedir(), '.global-skills');
            const centralizedCount = centralizeSkills(mergedSkills.global, globalHub);
            if (centralizedCount > 0) {
                console.log(`\n🏠 Phase 3.5: Centralized ${centralizedCount} skills into ${globalHub}`);
            }

            console.log(`\n🔗 Phase 4: Distributing ${mergedSkills.all.length} skills to all frameworks...\n`);

            // Phase 4: Distribute merged skills to all frameworks
            for (const adapter of adapters) {
                if (config.frameworks && config.frameworks[adapter.id] === false) {
                    console.log(`⏭️  Skipping ${adapter.name} (disabled in config)`);
                    continue;
                }
                try {
                    await adapter.sync(mergedSkills);
                } catch (err) {
                    console.error(`❌ [${adapter.name}] Sync failed: ${err.message}`);
                }
            }

            console.log('\n✨ All skills synchronized successfully!');
            break;
        }

        case 'watch': {
            console.log('👀 Watching for skills changes...\n');
            const { watchSkills } = require('../src/watch');
            watchSkills(config, async (skills) => {
                const adapters = createAdapters(config);
                // On change: re-collect + rediscover + redistribute
                const collectedSkills = collectFromFrameworks(adapters, config);
                const strategy = (config.resolution && config.resolution.conflictStrategy) || 'newest';
                const mergedSkills = mergeSkillSets(collectedSkills, skills, strategy);

                for (const adapter of adapters) {
                    if (config.frameworks && config.frameworks[adapter.id] === false) continue;
                    try {
                        await adapter.sync(mergedSkills);
                    } catch (err) {
                        console.error(`❌ [${adapter.name}] Sync failed: ${err.message}`);
                    }
                }
            });
            break;
        }

        case 'update':
        case 'upgrade': {
            const { updateSkills } = require('../src/update');
            updateSkills(config);
            break;
        }

        case 'init': {
            const dest = path.join(process.cwd(), '.aiskillsrc.json');
            if (fs.existsSync(dest)) {
                console.log(`⚠️ Config already exists at ${dest}`);
                break;
            }
            fs.writeFileSync(dest, JSON.stringify({
                searchPaths: [
                    "./skills",
                    "./agent-skills",
                    "~/.global-skills"
                ],
                frameworks: {
                    opencode: true,
                    qoder: true,
                    cursor: true,
                    claudecode: true,
                    antigravity: true
                }
            }, null, 2));
            console.log(`📝 Generated config at ${dest}`);
            break;
        }

        default:
            console.log(`
AI Skills Sync 🌐  v2.0.0
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Usage: aisync <command>

Commands:
  init       Initialize a local .aiskillsrc.json config file
  scan       Discover and list all available skills (from frameworks + searchPaths)
  sync       Collect from all frameworks + searchPaths, then distribute everywhere
  watch      Watch skill dirs and auto-sync on changes
  update     Bulk update all git-tracked community skills

How it works (sync):
  Phase 1: 📥 Collect native skills FROM each framework's own directories
  Phase 2: 📂 Scan configured searchPaths (./skills, ~/.global-skills, etc.)
  Phase 3: 🔗 Merge & deduplicate all discovered skills
  Phase 4: 📤 Distribute to every enabled framework

Supported Frameworks:
  ✦ OpenCode       ~/.config/opencode/skills/{name}/SKILL.md
  ✦ Qoder          ~/.qoder/skills/{name}/SKILL.md
  ✦ Cursor IDE     .cursor/rules/*.mdc (project-level)
  ✦ Claude Code    ~/.claude/commands/*.md + ~/.claude/plugins/
  ✦ Antigravity    ~/.gemini/antigravity/skills/{name}/SKILL.md

Examples:
  aisync init          # Create config in current project
  aisync scan          # Scan all frameworks + searchPaths for skills
  aisync sync          # Collect + merge + distribute to all agents
  aisync watch         # Watch and auto-sync
  aisync update        # Pull latest for git-tracked skills
`);
    }
}

main().catch(err => {
    console.error('❌ Error:', err.message);
    process.exit(1);
});
