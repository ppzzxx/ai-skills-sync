const fs = require('fs');
const path = require('path');
const BaseAdapter = require('./base-adapter');

class CursorAdapter extends BaseAdapter {
    get id() { return 'cursor'; }
    get name() { return 'Cursor IDE'; }

    async sync(skillsByScope) {
        // Cursor rules are ALWAYS project-level (.cursor/rules/*.mdc)
        // So we sync BOTH global and project skills to the current project's .cursor/rules/
        if (!this.isInsideProject()) return;

        const cursorRulesDir = path.join(process.cwd(), '.cursor', 'rules');
        this.ensureDir(cursorRulesDir);

        const allSkills = [...skillsByScope.global, ...skillsByScope.project];
        let count = 0;

        for (const skill of allSkills) {
            const mdcFile = path.join(cursorRulesDir, `${skill.id}.mdc`);

            const frontmatter = `---
description: ${skill.description || skill.name}
globs: *
alwaysApply: false
---
`;
            const skillContent = this.readSkillContent(skill.path);
            fs.writeFileSync(mdcFile, frontmatter + '\n' + skillContent, 'utf-8');
            count++;
        }

        if (count > 0) {
            console.log(`[${this.name}] ✅ Synced ${count} skills as .mdc rules`);
        }
    }
}

module.exports = CursorAdapter;
