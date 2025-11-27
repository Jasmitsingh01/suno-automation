import dotenv from "dotenv";
import { connect } from "puppeteer-real-browser";
import fetch from 'node-fetch'; // Ensure you have node-fetch installed

dotenv.config();

function getRandomGoogleCredentials() {
    const GoogleCredentials = JSON.parse(process.env.GOOGLE_CREDENTIALS || "[]");
    const randomIndex = Math.floor(Math.random() * GoogleCredentials.length);

    if (GoogleCredentials.length === 0) {
        throw new Error("No Google credentials available");
    }

    if (randomIndex >= GoogleCredentials.length) {
        throw new Error("Random index out of bounds");
    }

    console.log(`Selected Google credential: ${GoogleCredentials[randomIndex].email}`);
    return GoogleCredentials[randomIndex];
}


async function fetchOtpCode(API_URl, BearerToken) {
    const apiUrl = API_URl;
    const bearerToken = BearerToken;

    try {
        const res = await fetch(apiUrl, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${bearerToken}`,
                "Content-Type": "application/json"
            }
        });

        // Check if response is OK
        if (!res.ok) {
            throw new Error(`HTTP error! status: ${res.status}`);
        }

        const data = await res.json();
        console.log("📱 OTP API Response:", JSON.stringify(data, null, 2));

        // Check if currentCode exists
        if (!data || !data.currentCode || !data.currentCode.code) {
            throw new Error(`Invalid API response structure: ${JSON.stringify(data)}`);
        }

        console.log(`✅ Fetched OTP Code: ${data.currentCode.code}`);
        return data.currentCode.code;

    } catch (error) {
        console.error("❌ Error fetching OTP code:", error.message);
        throw error;
    }
}
async function setSliderByDrag(page, sliderLabel, targetValue) {
    try {
        console.log(`🎚️ Setting ${sliderLabel} to ${targetValue}%...`);

        // Scroll to the slider first
        await page.evaluate((label) => {
            const slider = document.querySelector(`div[role="slider"][aria-label="${label}"]`);
            if (slider) {
                slider.scrollIntoView({ behavior: 'instant', block: 'center' });
            }
        }, sliderLabel);

        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Get the slider element
        const sliderHandle = await page.evaluateHandle((label) => {
            return document.querySelector(`div[role="slider"][aria-label="${label}"]`);
        }, sliderLabel);

        const slider = sliderHandle.asElement();

        if (!slider) {
            console.log(`⚠️ ${sliderLabel} slider not found`);
            return false;
        }

        const box = await slider.boundingBox();

        if (!box) {
            console.log(`⚠️ Could not get ${sliderLabel} bounding box`);
            return false;
        }

        // Calculate target X position
        // targetValue is 0-100, we need to map it to the slider width
        const targetX = box.x + (box.width * targetValue / 100);
        const centerY = box.y + box.height / 2;

        // Start from center of slider
        const startX = box.x + box.width / 2;

        // Perform the drag operation
        await page.mouse.move(startX, centerY);
        await new Promise((resolve) => setTimeout(resolve, 200));

        await page.mouse.down();
        await new Promise((resolve) => setTimeout(resolve, 100));

        // Drag to target position with smooth movement
        await page.mouse.move(targetX, centerY, { steps: 20 });
        await new Promise((resolve) => setTimeout(resolve, 200));

        await page.mouse.up();
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Verify the value was set
        const finalValue = await page.evaluate((label) => {
            const slider = document.querySelector(`div[role="slider"][aria-label="${label}"]`);
            return slider ? parseInt(slider.getAttribute('aria-valuenow')) : null;
        }, sliderLabel);

        if (finalValue !== null) {
            console.log(`✅ ${sliderLabel} set to ${finalValue}% (target: ${targetValue}%)`);
            return Math.abs(finalValue - targetValue) <= 5; // Allow 5% tolerance
        }

        return false;

    } catch (error) {
        console.log(`❌ Error setting ${sliderLabel}: ${error.message}`);
        return false;
    }
}

async function activateCustomTab(page) {
    try {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        const availableButtons = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('button')).map(btn => ({
                text: btn.textContent.trim(),
                classes: btn.className,
                hasCustom: btn.textContent.includes('Custom')
            }));
        });

        // Try finding Custom button with more flexible selector
        const customButtonFound = await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button'));
            const customButton = buttons.find(el =>
                el.textContent.includes('Custom') ||
                el.querySelector('span')?.textContent === 'Custom'
            );

            if (customButton) {
                console.log('Found Custom button:', customButton.className);
                const isActive = customButton.classList.contains('active');
                console.log('Is active:', isActive);

                if (!isActive) {
                    customButton.click();
                    return 'clicked';
                }
                return 'already_active';
            }
            return 'not_found';
        });

        console.log(`✅ Custom button status: ${customButtonFound}`);

        // Wait for UI to update
        await new Promise((resolve) => setTimeout(resolve, 3000));

        // Multiple attempts to click Custom button
        let customActive = false;
        let attempts = 0;
        const maxAttempts = 5;

        while (!customActive && attempts < maxAttempts) {
            attempts++;
            console.log(`Attempt ${attempts} to activate Custom tab`);

            await page.evaluate(() => {
                const buttons = Array.from(document.querySelectorAll('button'));
                const customButton = buttons.find(el =>
                    el.textContent.trim() === 'Custom' &&
                    el.classList.contains('css-1tqwquh')
                );

                if (customButton) {
                    document.activeElement?.blur();
                    customButton.focus();
                    customButton.click();

                    const clickEvent = new MouseEvent('click', {
                        view: window,
                        bubbles: true,
                        cancelable: true
                    });
                    customButton.dispatchEvent(clickEvent);
                }
            });

            await new Promise((resolve) => setTimeout(resolve, 2000));

            customActive = await page.evaluate(() => {
                const buttons = Array.from(document.querySelectorAll('button'));
                const customButton = buttons.find(el =>
                    el.textContent.trim() === 'Custom' &&
                    el.classList.contains('css-1tqwquh')
                );
                return customButton?.classList.contains('active') || false;
            });

            if (customActive) {
                console.log(`✅ Custom tab activated on attempt ${attempts}`);
                break;
            } else {
                console.log(`⚠️ Custom tab not active after attempt ${attempts}`);
            }
        }

        if (!customActive) {
            console.log("Trying mouse click as last resort");
            const customButton = await page.evaluateHandle(() => {
                return Array.from(document.querySelectorAll('button')).find(
                    el => el.textContent.trim() === 'Custom'
                );
            });

            if (customButton) {
                const box = await customButton.boundingBox();
                if (box) {
                    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
                    await new Promise((resolve) => setTimeout(resolve, 2000));

                    customActive = await page.evaluate(() => {
                        const btn = Array.from(document.querySelectorAll('button')).find(
                            el => el.textContent.trim() === 'Custom'
                        );
                        return btn?.classList.contains('active') || false;
                    });
                }
            }
        }

        console.log(`✅ Final Custom tab status: ${customActive}`);

    }
    catch (error) {
        console.error("❌ Error activating custom tab:", error.message);
        throw error;
    }
}


async function typeLyrics(page, lyrics) {
    try {
        await page.evaluate(() => {
            const textarea = document.querySelector('textarea[placeholder*="Write some lyrics"]');
            if (textarea) {
                textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.waitForSelector('textarea[placeholder*="Write some lyrics"]', {
            timeout: 10000,
            visible: true
        });

        await page.type('textarea[placeholder*="Write some lyrics"]', lyrics);
        console.log("✅ Lyrics entered");
    } catch (error) {
        console.log("⚠️ Lyrics textarea not found (might be in Auto mode)");
    }
}


async function typeStyle(page, style) {
    try {
        await page.evaluate(() => {
            const textarea = document.querySelector('textarea[placeholder*="indie, electronic"]');
            if (textarea) {
                textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.waitForSelector('textarea[placeholder*="indie, electronic"]', {
            timeout: 10000,
            visible: true
        });

        await page.type('textarea[placeholder*="indie, electronic"]', style);
        console.log("✅ Style entered");
    } catch (error) {
        console.log("⚠️ Style textarea not found (might be in Auto mode)");
    }
}

async function setAdvancedOptions(page, vocalGender, mode, lyrics, wierdnessConstraint, styleConstraint) {
    console.log("Looking for Advanced Options...");

    // Scroll to Advanced Options
    await page.evaluate(() => {
        const advancedBtn = Array.from(document.querySelectorAll('div[role="button"]'))
            .find(el => el.textContent.includes('Advanced Options'));

        if (advancedBtn) {
            advancedBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    });

    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Click Advanced Options
    await page.evaluate(() => {
        const advancedBtn = Array.from(document.querySelectorAll('div[role="button"]'))
            .find(el => el.textContent.includes('Advanced Options'));

        if (advancedBtn) {
            advancedBtn.click();
        }
    });

    console.log("✅ Advanced Options clicked");

    // Wait for expansion
    await new Promise((resolve) => setTimeout(resolve, 1500));

    if (vocalGender === 'F' || vocalGender === 'f') {
        // Set Vocal Gender to Female
        await page.evaluate(() => {
            const femaleBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Female');

            if (femaleBtn) {
                femaleBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.evaluate(() => {
            const femaleBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Female');

            if (femaleBtn) {
                femaleBtn.click();
            }
        });

    } else {
        // Set Vocal Gender to Male
        await page.evaluate(() => {
            const maleBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Male');

            if (maleBtn) {
                maleBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }

        });

        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.evaluate(() => {
            const maleBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Male');

            if (maleBtn) {
                maleBtn.click();
            }
        });
    }

    console.log("✅ Vocal Gender set to " + vocalGender);
    if (mode == "Auto" || mode == "auto") {
        // Set Lyrics Mode to Auto
        await page.evaluate(() => {
            const autoBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Auto');

            if (autoBtn) {
                autoBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.evaluate(() => {
            const autoBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Auto');

            if (autoBtn) {
                autoBtn.click();
            }
        });

        console.log("✅ Lyrics Mode set to Auto");


    }
    else {
        // Set Lyrics Mode to Auto
        await page.evaluate(() => {
            const autoBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Manual');

            if (autoBtn) {
                autoBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
        await new Promise((resolve) => setTimeout(resolve, 500));

        await page.evaluate(() => {
            const autoBtn = Array.from(document.querySelectorAll('button'))
                .find(el => el.textContent.trim() === 'Manual');

            if (autoBtn) {
                autoBtn.click();
            }
        });

        console.log("✅ Lyrics Mode set to Manual");

    }

    // Wait for Auto mode UI to update
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Check if Auto mode is active and type prompt
    const isAutoMode = await page.evaluate(() => {
        const autoBtn = Array.from(document.querySelectorAll('button'))
            .find(el => el.textContent.trim() === 'Auto');
        return autoBtn?.getAttribute('data-selected') === 'true' ||
            autoBtn?.classList.contains('active');
    });

    if (isAutoMode) {
        console.log("✅ Auto mode detected, entering lyrics prompt");

        // Scroll to auto prompt textarea
        await page.evaluate(() => {
            const textarea = document.querySelector('textarea[aria-label="Auto lyrics prompt"]');
            if (textarea) {
                textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 500));

        // Wait for the textarea
        try {
            await page.waitForSelector('textarea[aria-label="Auto lyrics prompt"]', {
                timeout: 10000,
                visible: true
            });

            // Type the prompt
            await page.type('textarea[aria-label="Auto lyrics prompt"]', lyrics);
            console.log("✅ Auto lyrics prompt entered");
        } catch (error) {
            console.log("⚠️ Auto lyrics prompt textarea not found:", error.message);
        }
        if (wierdnessConstraint) {
            const wierdnessValue = parseInt(wierdnessConstraint);
            if (!isNaN(wierdnessValue) && wierdnessValue >= 0 && wierdnessValue <= 100) {
                const success = await setSliderByDrag(page, 'Weirdness', wierdnessValue);

                if (!success) {
                    console.log("⚠️ Weirdness slider may not be set correctly");
                }
            } else {
                console.log(`⚠️ Invalid wierdness value: ${wierdnessConstraint}`);
            }
        }

        // Set Style Influence slider  
        if (styleConstraint) {
            const styleValue = parseInt(styleConstraint);
            if (!isNaN(styleValue) && styleValue >= 0 && styleValue <= 100) {
                const success = await setSliderByDrag(page, 'Style Influence', styleValue);

                if (!success) {
                    console.log("⚠️ Style Influence slider may not be set correctly");
                }
            } else {
                console.log(`⚠️ Invalid style constraint value: ${styleConstraint}`);
            }
        }

    } else {
        console.log("⚠️ Not in Auto mode, skipping lyrics prompt");
    }

}
async function setSongTitle(page, songTitle) {
    try {
        console.log("🎵 Setting song title...");

        const selector = 'input[placeholder="Song Title (Optional)"]';

        // Wait for element to exist
        await page.waitForSelector(selector, { timeout: 5000 }).catch(() => null);

        // Don't scroll - stay where we are
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Method 1: Set value directly with React events
        const reactSet = await page.evaluate((sel, title) => {
            const input = document.querySelector(sel);
            if (!input) return false;

            // Clear first
            input.value = '';

            // Get React's fiber key
            const keys = Object.keys(input);
            const reactKey = keys.find(key => key.startsWith('__react'));

            if (reactKey) {
                // Has React - use proper setter
                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
                    window.HTMLInputElement.prototype,
                    'value'
                ).set;
                nativeInputValueSetter.call(input, title);
            } else {
                // No React detected - set directly
                input.value = title;
            }

            // Fire all events
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.dispatchEvent(new Event('blur', { bubbles: true }));

            return input.value === title;
        }, selector, songTitle);

        await new Promise((resolve) => setTimeout(resolve, 1000));

        if (reactSet) {
            console.log(`✅ Song title set via React: "${songTitle}"`);
            return;
        }

        // Method 2: Physical typing as fallback
        console.log("Trying keyboard typing method...");

        // Click to focus
        await page.click(selector);
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Select all and delete
        await page.keyboard.down('Control');
        await page.keyboard.press('KeyA');
        await page.keyboard.up('Control');
        await page.keyboard.press('Delete');
        await new Promise((resolve) => setTimeout(resolve, 300));

        // Type slowly
        await page.type(selector, songTitle, { delay: 120 });
        await new Promise((resolve) => setTimeout(resolve, 1000));

        // DON'T press Tab - instead click elsewhere
        await page.evaluate(() => {
            // Click on a neutral element
            const workspace = document.querySelector('button[aria-label="Open workspace dropdown"]');
            if (workspace) {
                workspace.focus();
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Final check
        const finalValue = await page.evaluate((sel) => {
            const input = document.querySelector(sel);
            return input ? input.value : '';
        }, selector);

        if (finalValue === songTitle) {
            console.log(`✅ Song title verified: "${songTitle}"`);
        } else {
            console.log(`⚠️ Title not persisted. Expected: "${songTitle}", Got: "${finalValue}"`);
            console.log("   Song will be created without custom title");
        }

    } catch (error) {
        console.log(`⚠️ Error setting song title: ${error.message}`);
    }
}

async function selectModel(page, modelVersion) {
    try {
        console.log(`🎼 Selecting model: ${modelVersion}...`);

        // Normalize input
        const normalizedModel = modelVersion.toLowerCase()
            .replace(/\s+pro\s*$/i, '')
            .replace(/\s+beta\s*$/i, '')
            .trim();

        // Wait for page stability
        await new Promise((resolve) => setTimeout(resolve, 3000));

        // Step 1: Click the dropdown button
        console.log("Step 1: Clicking dropdown button...");
        await page.click('button[data-context-menu-trigger="true"]');
        await new Promise((resolve) => setTimeout(resolve, 2500));
        console.log("✅ Dropdown opened");

        // Step 2: Find and click the model in the menu
        console.log("Step 2: Looking for model in menu...");

        const result = await page.evaluate((targetModel) => {
            // Model version mapping
            const versionMap = {
                'v5': 'v5',
                'v4.5+': 'v4.5+',
                'v4.5': 'v4.5',
                'v4.5-all': 'v4.5-all',
                'v4': 'v4',
                'v3.5': 'v3.5',
                'v3': 'v3',
                'v2': 'v2'
            };

            const searchVersion = versionMap[targetModel] || targetModel;

            // Find all context menu items
            const menuItems = document.querySelectorAll('div.context-menu-item');

            if (menuItems.length === 0) {
                return { success: false, error: 'No menu items found', count: 0 };
            }

            // Search through menu items
            for (const item of menuItems) {
                // Find the version span
                const versionSpan = item.querySelector('span.css-s40uml');
                if (!versionSpan) continue;

                // Get version text (e.g., "v4.5 Pro")
                const versionText = versionSpan.textContent.trim();

                // Check if it matches (exact match or starts with target)
                const matches = versionText === searchVersion ||
                    versionText.startsWith(searchVersion + ' ');

                if (matches) {
                    // Find the button in this item
                    const button = item.querySelector('button');
                    if (button) {
                        button.click();

                        // Get description
                        const desc = item.querySelector('span.css-14c8la3')?.textContent.trim() || '';

                        return {
                            success: true,
                            version: versionText,
                            description: desc
                        };
                    }
                }
            }

            // List available models if not found
            const available = Array.from(menuItems).map(item => {
                const span = item.querySelector('span.css-s40uml');
                return span ? span.textContent.trim() : 'unknown';
            });

            return {
                success: false,
                error: `Model ${searchVersion} not found`,
                available: available,
                count: menuItems.length
            };

        }, normalizedModel);

        // Handle result
        if (result.success) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            console.log(`✅ Model selected: ${result.version}`);
            console.log(`   Description: ${result.description}`);
            return true;
        } else {
            console.log(`⚠️ ${result.error}`);
            console.log(`   Found ${result.count} menu items`);
            if (result.available) {
                console.log(`   Available: ${result.available.join(', ')}`);
            }
            return false;
        }

    } catch (error) {
        console.log(`❌ Error selecting model: ${error.message}`);
        return false;
    }
}


async function typeSimplePrompt(page, prompt) {
    try {
        console.log("🎤 Entering Simple mode prompt...");

        // Scroll to textarea
        await page.evaluate(() => {
            const textarea = document.querySelector('textarea[placeholder*="Hip-hop"]');
            if (textarea) {
                textarea.scrollIntoView({ behavior: 'instant', block: 'center' });
            }
        });

        await new Promise((resolve) => setTimeout(resolve, 1000));

        // Wait for textarea to exist
        await page.waitForSelector('textarea[placeholder*="Hip-hop"]', {
            timeout: 10000,
            visible: true
        });

        // Click to focus
        await page.click('textarea[placeholder*="Hip-hop"]');
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Clear any existing text
        await page.evaluate(() => {
            const textarea = document.querySelector('textarea[placeholder*="Hip-hop"]');
            if (textarea) {
                textarea.value = '';
            }
        });

        // Type the prompt
        await page.type('textarea[placeholder*="Hip-hop"]', prompt, { delay: 50 });

        await new Promise((resolve) => setTimeout(resolve, 500));

        console.log(`✅ Simple mode prompt entered: "${prompt}"`);
        return true;

    } catch (error) {
        console.log(`❌ Error entering prompt: ${error.message}`);
        return false;
    }
}

async function getBothGeneratedSongs(page) {
    try {
        console.log("🎵 Extracting both generated songs...");

        // Wait for songs to be ready
        await new Promise((resolve) => setTimeout(resolve, 5000));

        // Wait for clip rows
        await page.waitForSelector('div[data-testid="clip-row"]', {
            timeout: 40000,
            visible: true
        });

        console.log("✅ Songs found!");
        await new Promise((resolve) => setTimeout(resolve, 2000));

        // Extract details from first 2 clip rows
        const songsData = await page.evaluate(() => {
            const clipRows = document.querySelectorAll('div[data-testid="clip-row"]');
            const songs = [];

            // Get first 2 songs
            for (let i = 0; i < Math.min(2, clipRows.length); i++) {
                const clipRow = clipRows[i];

                // Extract song ID from URL
                const link = clipRow.querySelector('a[href*="/song/"]');
                const href = link ? link.getAttribute('href') : null;
                const songId = href ? href.split('/song/')[1] : null;

                // Extract title
                const title = link ? link.textContent.trim() : 'Untitled';

                // Extract image
                const img = clipRow.querySelector('img[alt*="artwork"]');
                const imageUrl = img ? (img.src || img.getAttribute('data-src')) : null;

                // Extract model
                const modelSpan = clipRow.querySelector('span.css-1o0qssg');
                const model = modelSpan ? modelSpan.textContent.trim() : 'Unknown';

                // Extract duration
                const durationDiv = clipRow.querySelector('div.css-421ta7');
                const duration = durationDiv ? durationDiv.textContent.trim() : '';

                // Extract prompt/description
                const descDiv = clipRow.querySelector('div.css-ingj1g');
                const prompt = descDiv ? descDiv.textContent.trim() : '';

                if (songId) {
                    songs.push({
                        songId,
                        title,
                        imageUrl,
                        model,
                        duration,
                        prompt,
                        variationNumber: i + 1
                    });
                }
            }

            return songs;
        });

        if (!songsData || songsData.length === 0) {
            console.log("⚠️ Could not extract songs");
            return null;
        }

        // Add URLs for each song
        const songsWithUrls = songsData.map(song => ({
            ...song,
            songUrl: `https://suno.com/song/${song.songId}`,
            audioUrl: `https://cdn1.suno.ai/${song.songId}.mp3`,
            imageUrl: song.imageUrl
        }));

        console.log(`✅ Extracted ${songsWithUrls.length} songs:`);
        songsWithUrls.forEach((song, index) => {
            console.log(`\n   Song ${index + 1}:`);
            console.log(`   Title: ${song.title}`);
            console.log(`   Duration: ${song.duration}`);
            console.log(`   Model: ${song.model}`);
            console.log(`   Audio: ${song.audioUrl}`);
        });

        return songsWithUrls;

    } catch (error) {
        console.log(`❌ Error: ${error.message}`);
        return null;
    }
}



async function audioSuno(req, res) {
    try {

        const { songTitle, lyrics, style, vocalGender, customeMode, wierdnessConstraint, styleConstraint, prompt, model, lyrics_mode } = req.body;
        if (customeMode) {
            if ((!songTitle || !lyrics || !style || !vocalGender || !wierdnessConstraint || !styleConstraint || !lyrics_mode || !model)) {
                return res.status(400).json({
                    message: "custome mode fileds are songTitle, lyrics, style, vocalGender, wierdnessConstraint, styleConstraint, lyrics_mode"
                });
            }
        }
        else {
            if (!prompt || !model) {
                return res.status(400).json({
                    message: "All fields are required"
                });
            }
        }


        // Connect to browser (Windows & Lambda compatible)
        const browser = await connect({
            headless: true,
            turnstile: true,
            executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
            customConfig: {
                chromePath: process.env.CHROME_PATH || '/usr/bin/google-chrome'
            }
        });

        const { email, password, api_url, bearer_token } = getRandomGoogleCredentials();
        console.log("✅ Browser connected");

        const pages = await browser.browser.pages();
        const page = pages[0];

        // Navigate to Google accounts
        await page.goto("https://accounts.google.com/", {
            waitUntil: ["networkidle2"],
            timeout: 120000,
        });

        // Authentication flow
        await page.waitForSelector('input[type="email"]', { timeout: 120000 });
        await new Promise((resolve) => setTimeout(resolve, 6000));
        await page.type('input[type="email"]', email);
        await page.keyboard.press("Enter");
        await new Promise((resolve) => setTimeout(resolve, 6000));

        // Wait for password field
        await page.waitForSelector('input[type="password"]', { timeout: 120000 });
        await page.type('input[type="password"]', password);
        await page.keyboard.press("Enter");
        await new Promise((resolve) => setTimeout(resolve, 6000));
        await page.waitForSelector('input[type="tel"], input[name="totpPin"]', { visible: true, timeout: 20000 });
        // Fetch the OTP code dynamically
        const otpCode = await fetchOtpCode(api_url, bearer_token);
        // Type OTP and submit
        await page.type('input[type="tel"], input[name="totpPin"]', otpCode);
        await page.keyboard.press('Enter');
        await page.waitForNavigation({ waitUntil: "networkidle2" });

        console.log("✅ Authentication successful");
        await page.keyboard.press("Escape");

        await page.goto("https://suno.com/home", {
            waitUntil: ["networkidle2", 'domcontentloaded'],
            timeout: 120000,
        });

        console.log("✅ Navigation to Suno successful");

        await page.evaluate(() => {
            const button = Array.from(document.querySelectorAll('button')).find(
                el => el.textContent.trim() === 'Sign Up'
            );
            if (button) button.click();
        });

        console.log("✅ Sign Up button clicked");

        await page.waitForSelector('.cl-socialButtonsIconButton__google', {
            visible: true,
            timeout: 5000
        });

        // Click the Google sign-in button
        await page.click('.cl-socialButtonsIconButton__google');
        console.log("✅ Google sign-in button clicked");

        // Wait for navigation to Google account chooser
        await page.waitForNavigation({
            waitUntil: 'networkidle2',
            timeout: 30000
        });

        console.log("✅ Navigated to Google account chooser");

        // Wait for the account element and click it
        try {
            await page.waitForSelector(`[data-email="${email}"]`, {
                timeout: 10000,
                visible: true
            });
            await page.click(`[data-email="${email}"]`);
        } catch (e) {
            await page.evaluate((emailToFind) => {
                const elements = Array.from(document.querySelectorAll('[data-email]'));
                const targetElement = elements.find(el =>
                    el.getAttribute('data-email') === emailToFind
                );

                if (targetElement) {
                    targetElement.click();
                } else {
                    const emailDiv = Array.from(document.querySelectorAll('div')).find(
                        div => div.textContent.includes(emailToFind)
                    );
                    if (emailDiv && emailDiv.closest('[role="link"]')) {
                        emailDiv.closest('[role="link"]').click();
                    }
                }
            }, email);
        }

        console.log("✅ Email account clicked");

        // Wait for redirect back to Suno
        await page.waitForNavigation({
            waitUntil: 'networkidle2',
            timeout: 30000
        });

        console.log("✅ Successfully authenticated with Suno");
        await new Promise((resolve) => setTimeout(resolve, 5000));
        await selectModel(page, model);
        if (customeMode) {
            await activateCustomTab(page);
            if (lyrics_mode != "auto") {
                await typeLyrics(page, lyrics);
            }
            else {
                await typeStyle(page, style);
            }
            await setAdvancedOptions(page, vocalGender, lyrics_mode, lyrics, wierdnessConstraint, styleConstraint);
            if (songTitle !== "") {
                await setSongTitle(page, songTitle);
            }
        } else {
            // Implement ai mode to genreate music
            await typeSimplePrompt(page, prompt);

        }

        console.log("🎵 Clicking Create button...");
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const createBtn = await page.$('button[aria-label="Create song"]');
        if (createBtn) {
            await page.evaluate(() => {
                document.querySelector('button[aria-label="Create song"]')?.scrollIntoView({
                    behavior: 'instant',
                    block: 'center'
                });
            });

            await new Promise((resolve) => setTimeout(resolve, 500));
            await createBtn.click();

            console.log("✅ Create button clicked - song generation started!");
            await new Promise((resolve) => setTimeout(resolve, 10000));
        } else {
            throw new Error("Create button not found");
        }
        // Wait for generation
        await new Promise((resolve) => setTimeout(resolve, 60000));

        // Get both songs details
        const bothSongs = await getBothGeneratedSongs(page);
        // Final success response
        res.status(200).json({
            success: true,
            message: "Audio Suno automation completed successfully",
            email: email,
            songs: bothSongs
        });

    } catch (error) {
        console.error("Error in audioSuno:", error);
        res.status(500).json({
            success: false,
            error: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
};

export default audioSuno;
