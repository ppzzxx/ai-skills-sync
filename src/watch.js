const chokidar = require('chokidar');
const path = require('path');
const { discoverSkills } = require('./discover');

// Simple debounce to prevent sync floods if many files change at once
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function watchSkills(config, syncCallback) {
    // Only watch actual existing directories to prevent chokidar errors
    const fs = require('fs');
    const validPaths = config.searchPaths.filter(p => fs.existsSync(p));

    if (validPaths.length === 0) {
        console.error('❌ No valid skill paths to watch.');
        return;
    }

    console.log(`[Watch] Monitoring directories:\n  ${validPaths.join('\n  ')}`);

    const watcher = chokidar.watch(validPaths, {
        ignored: /(^|[\/\\])\../, // ignore dotfiles
        persistent: true,
        ignoreInitial: true, // Don't trigger 'add' for all existing files at startup
        depth: 2 // Assuming skills are 1-2 levels deep from roots
    });

    const triggerSync = debounce(async () => {
        console.log('\n🔄 [Watch] Changes detected! Running sync...');
        const startTime = Date.now();

        // 1. Re-discover all files
        const allSkills = discoverSkills(config);

        // 2. Pass them back to caller to run the adapters
        await syncCallback(allSkills);

        console.log(`✨ [Watch] Background sync completed in ${Date.now() - startTime}ms.`);
    }, 1000); // 1-second debounce window

    watcher
        .on('add', filePath => {
            console.log(`[Watch] Added: ${path.basename(filePath)}`);
            triggerSync();
        })
        .on('change', filePath => {
            // Optional: Log but limit noise
            triggerSync();
        })
        .on('unlink', filePath => {
            console.log(`[Watch] Removed: ${path.basename(filePath)}`);
            triggerSync();
        })
        .on('unlinkDir', dirPath => {
            console.log(`[Watch] Directory removed: ${path.basename(dirPath)}`);
            triggerSync();
        });

    // Run initial sync once at startup
    triggerSync();

    return watcher;
}

module.exports = { watchSkills };
