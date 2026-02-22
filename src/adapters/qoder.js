const path = require('path');
const os = require('os');
const BaseAdapter = require('./base-adapter');

class QoderAdapter extends BaseAdapter {
    get id() { return 'qoder'; }
    get name() { return 'Qoder'; }

    async sync(skillsByScope) {
        // Global skills → ~/.qoder/skills/
        const globalDir = path.join(os.homedir(), '.qoder', 'skills');
        const globalCount = this.syncSkillsToDir(skillsByScope.global, globalDir);

        // Project skills → .qoder/skills/ (only if inside a project)
        let projectCount = 0;
        if (this.isInsideProject() && skillsByScope.project.length > 0) {
            const projectDir = path.join(process.cwd(), '.qoder', 'skills');
            projectCount = this.syncSkillsToDir(skillsByScope.project, projectDir);
        }

        console.log(`[${this.name}] ✅ Synced ${globalCount} global + ${projectCount} project skills`);
    }
}

module.exports = QoderAdapter;
