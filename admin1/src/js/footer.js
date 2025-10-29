// Store the last known hash of footer.json
let lastFooterHash = null;

// Function to load and apply configuration
async function loadAndApplyConfig() {
    try {
        // Fetch the current hash
        const hashResponse = await fetch('/footer-hash');
        if (!hashResponse.ok) {
            throw new Error(`HTTP error! Status: ${hashResponse.status}`);
        }
        const { hash } = await hashResponse.json();

        // Apply configuration only if the hash has changed or is the first load
        if (lastFooterHash !== hash) {
            lastFooterHash = hash;

            // Fetch config from API
            const annResponse = await fetch('/api/announcements');
            if (!annResponse.ok) {
                throw new Error(`HTTP error! Status: ${annResponse.status}`);
            }
            const data = await annResponse.json();
            if (!data.success) {
                throw new Error('API error');
            }

            const config = {
                ann_data: data.ann_data,
                announcements_txt: {
                    firstann: data.announcements_txt[0],
                    secondann: data.announcements_txt[1],
                    thirdann: data.announcements_txt[2],
                },
                activated: data.activated,
            };

            applyConfig(config);
            console.log('Footer configuration updated with new hash:', hash);
        } else {
            console.log('No changes in footer.json, skipping update.');
        }
    } catch (error) {
        console.error('Failed to load or apply footer configuration:', error);
    }
}

// Function to apply configuration changes
function applyConfig(config) {
    var section = config['ann_data'] || {};
    var announcements = config['announcements_txt'] || {};
    var activated = config['activated'] || {};

    $(".marquee_parent").css("background-color", section.bgcolor);
    $("#runner").css({
        "animation": "marquee " + section.speed + "s linear infinite",
        "font-size": section.fontsize + "px",
        "color": section.color,
        "font-weight": section.fontweight
    });
    // Removed text-shadow as it's not in data; add if needed

    var separator = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
    var firstann = '';

    if (activated.ann1) {
        firstann += announcements.firstann;
    }

    if (activated.ann2) {
        if (firstann !== '') {
            firstann += separator;
        }
        firstann += announcements.secondann;
    }

    if (activated.ann3) {
        if (firstann !== '') {
            firstann += separator;
        }
        firstann += announcements.thirdann;
    }

    $("#runner").html(firstann || 'No active announcements');
}

// Function to periodically check for updates
async function checkForFooterUpdates() {
    try {
        await loadAndApplyConfig();
    } catch (error) {
        console.error('Error checking for footer updates:', error);
    }
}

// Initial call to load configuration
loadAndApplyConfig();

// Poll for updates every 5 seconds
setInterval(checkForFooterUpdates, 5000);