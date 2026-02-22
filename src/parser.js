const fs = require('fs');
const path = require('path');

function parseMarkdownFrontmatter(content) {
    // Support both \r\n (Windows) and \n (Unix/macOS) line endings
    const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) return null;

    const data = {};
    match[1].split(/\r?\n/).forEach(line => {
        const [key, ...valueParts] = line.split(':');
        if (key && valueParts.length > 0) {
            data[key.trim()] = valueParts.join(':').trim().replace(/['"]/g, '');
        }
    });
    return data;
}

function parseSkillMetadata(skillPath) {
    const id = path.basename(skillPath);
    let name = id;
    let description = '';

    const possibleFiles = ['skill.md', 'README.md'];

    for (const file of possibleFiles) {
        const fullPath = path.join(skillPath, file);
        if (fs.existsSync(fullPath)) {
            const content = fs.readFileSync(fullPath, 'utf-8');

            const frontmatter = parseMarkdownFrontmatter(content);
            if (frontmatter) {
                if (frontmatter.name) name = frontmatter.name;
                if (frontmatter.description) description = frontmatter.description;
            } else if (file === 'README.md' && !description) {
                // Fallback to first non-empty, non-heading line
                const lines = content.split(/\r?\n/).filter(l => l.trim().length > 0 && !l.startsWith('#'));
                if (lines.length > 0) {
                    description = lines[0].trim().substring(0, 150);
                }
            }
            break; // Found metadata, don't check other files
        }
    }

    return { id, name, description, path: skillPath };
}

module.exports = { parseSkillMetadata };
