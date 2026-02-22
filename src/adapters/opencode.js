const path = require('path');
const os = require('os');
const BaseAdapter = require('./base-adapter');

class OpenCodeAdapter extends BaseAdapter {
    get id() { return 'opencode'; }
    get name() { return 'OpenCode'; }

    async sync(skillsByScope) {
        // Global skills → ~/.config/opencode/skills/
        const globalDir = path.join(os.homedir(), '.config', 'opencode', 'skills');
        const globalCount = this.syncSkillsToDir(skillsByScope.global, globalDir);

        // Project skills → .opencode/skills/ (only if inside a project)
        let projectCount = 0;
        if (this.isInsideProject() && skillsByScope.project.length > 0) {
            const projectDir = path.join(process.cwd(), '.opencode', 'skills');
            projectCount = this.syncSkillsToDir(skillsByScope.project, projectDir);
        }

        console.log(`[${this.name}] ✅ Synced ${globalCount} global + ${projectCount} project skills`);
    }
}

module.exports = OpenCodeAdapter;
