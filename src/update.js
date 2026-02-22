const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { discoverSkills } = require('./discover');

function updateSkills(config) {
    console.log('📦 Scanning for updateable skills (Git tracked)...');
    const result = discoverSkills(config);
    const skills = result.all;

    let updatedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (const skill of skills) {
        const isGitRepo = fs.existsSync(path.join(skill.path, '.git'));

        if (isGitRepo) {
            process.stdout.write(`⏳ Updating [${skill.name || skill.id}] ... `);
            try {
                const output = execSync('git pull --rebase', {
                    cwd: skill.path,
                    encoding: 'utf-8',
                    stdio: 'pipe' // Capture output cleanly
                });

                if (output.includes('Already up to date') || output.includes('up to date')) {
                    console.log(`✔️ Already up to date.`);
                } else {
                    console.log(`🚀 Updated successfully!`);
                    updatedCount++;
                }
            } catch (err) {
                // If git fails (e.g., local changes, no internet, detached HEAD)
                console.log(`❌ Failed.`);
                console.error(`   └─ Error: ${err.message.split('\n')[0].substring(0, 100)}...`);
                errorCount++;
            }
        } else {
            // pure local/manual skills are just skipped silently or optionally counted
            skippedCount++;
        }
    }

    console.log('\n=======================================');
    console.log(`🎉 Update Complete!`);
    console.log(`   - 🚀 Updated   : ${updatedCount}`);
    console.log(`   - 🛡️ Skipped   : ${skippedCount} (Local/Private skills)`);
    if (errorCount > 0) {
        console.log(`   - ❌ Errors    : ${errorCount}`);
    }

    if (updatedCount > 0) {
        console.log(`\n💡 Tip: Run 'aisync sync' to push the updated skills to your agents!`);
    }
}

module.exports = { updateSkills };
