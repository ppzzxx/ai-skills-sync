const fs = require('fs');
const path = require('path');
const os = require('os');
const BaseAdapter = require('./base-adapter');
const { AISYNC_MARKER } = require('./base-adapter');
const { parseSkillMetadata } = require('../parser');

class ClaudeCodeAdapter extends BaseAdapter {
    get id() { return 'claudecode'; }
    get name() { return 'Claude Code'; }

    /**
     * Claude Code stores skills/plugins in these locations:
     *   ~/.claude/plugins/marketplaces/<marketplace>/<category>/<plugin-name>/
     *   ~/.claude/commands/<name>.md (flat files, not directories)
     *
     * We deep-scan the plugins directory structure to find actual plugin folders
     * (ones containing README.md, SKILL.md, commands/, skills/, or agents/).
     */
    getNativeSkillDirs() {
        // Return empty — we override collect() directly for Claude's special structure
        return [];
    }

    /**
     * Override collect() because Claude Code has a deeply nested plugin structure
     * that doesn't match the simple "directory of skill folders" pattern.
     */
    collect() {
        const collected = [];

        const pluginsDir = path.join(os.homedir(), '.claude', 'plugins');
        if (fs.existsSync(pluginsDir)) {
            this._collectPluginsRecursive(pluginsDir, collected, 0);
        }

        if (collected.length > 0) {
            console.log(`[${this.name}] 📥 Collected ${collected.length} native skill(s)`);
        }

        return collected;
    }

    /**
     * Recursively walk the plugins directory.
     * A folder is considered a "plugin" (leaf skill) when it contains:
     *   - README.md or SKILL.md (documentation)
     *   - commands/ or skills/ or agents/ subfolder (actual functionality)
     * We collect these leaf plugins as skills, referencing the plugin folder itself.
     */
    _collectPluginsRecursive(dir, results, depth) {
        // Safety: limit recursion depth
        if (depth > 6) return;

        try {
            const items = fs.readdirSync(dir);
            for (const item of items) {
                if (item.startsWith('.')) continue;
                const itemPath = path.join(dir, item);

                let stat;
                try {
                    stat = fs.lstatSync(itemPath);
                } catch (err) { continue; }

                // Skip symlinks (those could be aisync-managed)
                if (stat.isSymbolicLink()) continue;
                if (!stat.isDirectory()) continue;

                // Check for various indicators of an actual plugin (complex or simple documentation-only)
                const hasReadme = fs.existsSync(path.join(itemPath, 'README.md'));
                const hasSkillMd = fs.existsSync(path.join(itemPath, 'SKILL.md')) ||
                    fs.existsSync(path.join(itemPath, 'skill.md'));
                const hasCommands = fs.existsSync(path.join(itemPath, 'commands'));
                const hasSkills = fs.existsSync(path.join(itemPath, 'skills'));
                const hasAgents = fs.existsSync(path.join(itemPath, 'agents'));
                const hasClaudePlugin = fs.existsSync(path.join(itemPath, '.claude-plugin'));

                // Container detection: folders with sub-containers like "plugins/",
                // "external_plugins/", "marketplaces/" are intermediary directories,
                // NOT leaf plugins — must recurse deeper.
                const hasPluginsSubdir = fs.existsSync(path.join(itemPath, 'plugins'));
                const hasExternalPlugins = fs.existsSync(path.join(itemPath, 'external_plugins'));
                const hasMarketplaces = fs.existsSync(path.join(itemPath, 'marketplaces'));
                const isContainer = hasPluginsSubdir || hasExternalPlugins || hasMarketplaces;

                // A Claude plugin is a leaf directory (not a container) 
                // that contains either explicit Claude metadata or useful documentation/commands
                const hasContent = hasReadme || hasSkillMd || hasCommands || hasSkills || hasAgents || hasClaudePlugin;
                const looksLikePlugin = !isContainer && hasContent;

                if (looksLikePlugin) {
                    // Skip if aisync-managed
                    if (this._isAisyncManaged(itemPath)) continue;

                    const metadata = parseSkillMetadata(itemPath);
                    metadata.scope = 'global';
                    metadata.sourceFramework = this.id;
                    results.push(metadata);
                    // Don't recurse into this folder further — it's a leaf plugin
                } else {
                    // Not a plugin itself, go deeper (e.g. marketplaces/, plugins/ containers)
                    this._collectPluginsRecursive(itemPath, results, depth + 1);
                }
            }
        } catch (err) {
            // Skip unreadable dirs
        }
    }

    async sync(skillsByScope) {
        // Global skills → ~/.claude/commands/
        const globalDir = path.join(os.homedir(), '.claude', 'commands');
        this.ensureDir(globalDir);

        let globalCount = 0;
        for (const skill of skillsByScope.global) {
            const cmdFile = path.join(globalDir, `${skill.id}.md`);
            const content = this._buildCommandMd(skill);
            fs.writeFileSync(cmdFile, content, 'utf-8');
            globalCount++;
        }

        // Project skills → .claude/commands/ (only if inside a project)
        let projectCount = 0;
        if (this.isInsideProject() && skillsByScope.project.length > 0) {
            const projectDir = path.join(process.cwd(), '.claude', 'commands');
            this.ensureDir(projectDir);

            for (const skill of skillsByScope.project) {
                const cmdFile = path.join(projectDir, `${skill.id}.md`);
                const content = this._buildCommandMd(skill);
                fs.writeFileSync(cmdFile, content, 'utf-8');
                projectCount++;
            }
        }

        console.log(`[${this.name}] ✅ Synced ${globalCount} global + ${projectCount} project skills`);
    }

    _buildCommandMd(skill) {
        let content = `# ${skill.name}\n\n`;
        if (skill.description) {
            content += `${skill.description}\n\n`;
        }
        content += this.readSkillContent(skill.path);
        // Add marker so we can identify aisync-managed files during collection
        if (!content.includes(AISYNC_MARKER)) {
            content += `\n${AISYNC_MARKER}\n`;
        }
        return content;
    }
}

module.exports = ClaudeCodeAdapter;
