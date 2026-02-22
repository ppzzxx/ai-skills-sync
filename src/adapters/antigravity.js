const path = require('path');
const os = require('os');
const BaseAdapter = require('./base-adapter');

class AntigravityAdapter extends BaseAdapter {
    get id() { return 'antigravity'; }
    get name() { return 'Antigravity (Gemini)'; }

    async sync(skillsByScope) {
        // Global skills → ~/.gemini/antigravity/skills/
        const globalDir = path.join(os.homedir(), '.gemini', 'antigravity', 'skills');
        const globalCount = this.syncSkillsToDir(skillsByScope.global, globalDir);

        // Also sync to ~/.gemini/skills/ for Gemini CLI compatibility
        if (skillsByScope.global.length > 0) {
            const geminiCliDir = path.join(os.homedir(), '.gemini', 'skills');
            this.syncSkillsToDir(skillsByScope.global, geminiCliDir);
        }

        // Project skills → .agent/skills/ (only if inside a project)
        let projectCount = 0;
        if (this.isInsideProject() && skillsByScope.project.length > 0) {
            const projectDir = path.join(process.cwd(), '.agent', 'skills');
            projectCount = this.syncSkillsToDir(skillsByScope.project, projectDir);
        }

        console.log(`[${this.name}] ✅ Synced ${globalCount} global + ${projectCount} project skills`);
    }
}

module.exports = AntigravityAdapter;
