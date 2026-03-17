// App State
let currentFormat = null;
let stream = null;
let capturedFrames = [];
let totalShots = 0;
let currentShot = 0;
let countdownInterval = null;

// DOM Elements
const selectionScreen = document.getElementById('selection-screen');
const cameraScreen = document.getElementById('camera-screen');
const previewScreen = document.getElementById('preview-screen');
const formatBtns = document.querySelectorAll('.format-btn');
const cameraFeed = document.getElementById('camera-feed');
const startBtn = document.getElementById('start-btn');
const cancelBtn = document.getElementById('cancel-btn');
const countdownOverlay = document.getElementById('countdown-overlay');
const flashOverlay = document.getElementById('flash-overlay');
const shotIndicators = document.getElementById('shot-indicators');
const finalResult = document.getElementById('final-result');
const downloadBtn = document.getElementById('download-btn');
const restartBtn = document.getElementById('restart-btn');
const canvas = document.getElementById('composite-canvas');
const ctx = canvas.getContext('2d');

// --- Format Definitions ---
const FORMATS = {
    '4x1': { shots: 4, cols: 1, rows: 4, width: 400, height: 400 },
    '3x2': { shots: 6, cols: 2, rows: 3, width: 400, height: 300 },
    '1x1': { shots: 1, cols: 1, rows: 1, width: 600, height: 600 }
};

// --- Event Listeners ---

// 1. Format Selection
formatBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
        currentFormat = btn.getAttribute('data-format');
        totalShots = FORMATS[currentFormat].shots;
        await startCamera();
        setupIndicators();
        switchScreen(selectionScreen, cameraScreen);
    });
});

// 2. Navigation
cancelBtn.addEventListener('click', () => {
    stopCamera();
    switchScreen(cameraScreen, selectionScreen);
});

restartBtn.addEventListener('click', () => {
    capturedFrames = [];
    currentShot = 0;
    switchScreen(previewScreen, selectionScreen);
});

// 3. Start Photobooth Sequence
startBtn.addEventListener('click', () => {
    startBtn.style.display = 'none';
    cancelBtn.style.display = 'none';
    capturedFrames = [];
    currentShot = 0;
    
    // Reset indicators
    document.querySelectorAll('.indicator-dot').forEach(dot => dot.classList.remove('active'));
    
    // Start the first countdown
    runCountdown();
});


// --- Core Functions ---

function switchScreen(from, to) {
    from.classList.remove('active-screen');
    from.classList.add('hidden-screen');
    to.classList.remove('hidden-screen');
    to.classList.add('active-screen');
}

async function startCamera() {
    try {
        const constraints = {
            video: {
                facingMode: 'user', // Prefer front camera
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        cameraFeed.srcObject = stream;
    } catch (err) {
        console.error("Error accessing camera: ", err);
        alert("Could not access camera. Please allow permissions.");
    }
}

function stopCamera() {
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        cameraFeed.srcObject = null;
        stream = null;
    }
}

function setupIndicators() {
    shotIndicators.innerHTML = '';
    for (let i = 0; i < totalShots; i++) {
        const dot = document.createElement('div');
        dot.classList.add('indicator-dot');
        shotIndicators.appendChild(dot);
    }
}

function runCountdown() {
    let count = 3;
    countdownOverlay.textContent = count;
    countdownOverlay.classList.remove('hidden');

    countdownInterval = setInterval(() => {
        count--;
        if (count > 0) {
            countdownOverlay.textContent = count;
        } else {
            clearInterval(countdownInterval);
            countdownOverlay.classList.add('hidden');
            captureFrame();
        }
    }, 1000);
}

function captureFrame() {
    // Flash effect
    flashOverlay.classList.add('flash-active');
    setTimeout(() => flashOverlay.classList.remove('flash-active'), 300);

    // Grab frame from video
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = cameraFeed.videoWidth;
    tempCanvas.height = cameraFeed.videoHeight;
    const tempCtx = tempCanvas.getContext('2d');
    
    // Handle mirroring (so saved image looks like the preview)
    tempCtx.translate(tempCanvas.width, 0);
    tempCtx.scale(-1, 1);
    tempCtx.drawImage(cameraFeed, 0, 0, tempCanvas.width, tempCanvas.height);
    
    capturedFrames.push(tempCanvas);

    // Update Indicators
    const dots = document.querySelectorAll('.indicator-dot');
    if (dots[currentShot]) {
        dots[currentShot].classList.add('active');
    }

    currentShot++;

    if (currentShot < totalShots) {
        // Run next countdown after a short delay
        setTimeout(runCountdown, 1000);
    } else {
        // Sequence Complete
        setTimeout(assembleStrip, 1000);
    }
}

function assembleStrip() {
    stopCamera();
    
    const config = FORMATS[currentFormat];
    const margin = 20; // Internal padding
    const headerSpace = 60; // Space for "ScribbleBooth" text at top
    
    // Calculate total canvas size
    const stripWidth = (config.cols * config.width) + (margin * (config.cols + 1));
    const stripHeight = headerSpace + (config.rows * config.height) + (margin * (config.rows + 1));
    
    canvas.width = stripWidth;
    canvas.height = stripHeight;

    // Fill background (white, or slight off-white for paper feel)
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw rough border around the whole strip
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 15;
    // Wobbly rect function
    drawWobblyRect(ctx, 10, 10, canvas.width - 20, canvas.height - 20);

    // Add Title at top
    ctx.fillStyle = "#111";
    ctx.font = "40px 'Patrick Hand', cursive, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ScribbleBooth", canvas.width / 2, 50);

    // Draw frames
    let frameIndex = 0;
    for (let r = 0; r < config.rows; r++) {
        for (let c = 0; c < config.cols; c++) {
            if (frameIndex >= capturedFrames.length) break;

            const x = margin + (c * (config.width + margin));
            const y = headerSpace + margin + (r * (config.height + margin));

            const frame = capturedFrames[frameIndex];
            
            // Crop calculations to make it fit exactly in target width/height
            // We want to center-crop the 16:9/4:3 webcam feed into the target aspect ratio
            const frameRatio = frame.width / frame.height;
            const targetRatio = config.width / config.height;
            
            let sx=0, sy=0, sWidth=frame.width, sHeight=frame.height;
            
            if (frameRatio > targetRatio) {
                // Video is wider than target. Crop horizontal.
                sWidth = frame.height * targetRatio;
                sx = (frame.width - sWidth) / 2;
            } else {
                // Video is taller than target. Crop vertical.
                sHeight = frame.width / targetRatio;
                sy = (frame.height - sHeight) / 2;
            }

            // Draw image inside cell
            ctx.drawImage(frame, sx, sy, sWidth, sHeight, x, y, config.width, config.height);
            
            // Draw a wobbly black border around each cell
            ctx.strokeStyle = "#333";
            ctx.lineWidth = 8;
            drawWobblyRect(ctx, x, y, config.width, config.height);

            frameIndex++;
        }
    }

    // Export to Image Element
    const dataURL = canvas.toDataURL('image/jpeg', 0.9);
    finalResult.src = dataURL;
    
    // Set Download link
    const now = new Date();
    downloadBtn.href = dataURL;
    downloadBtn.download = `scribblebooth-${currentFormat}-${now.getTime()}.jpg`;

    // Reset UI
    startBtn.style.display = 'inline-block';
    cancelBtn.style.display = 'inline-block';
    
    switchScreen(cameraScreen, previewScreen);
}

// utility function to draw imperfect rects for that coloring-book style
function drawWobblyRect(context, x, y, w, h) {
    context.beginPath();
    
    // Random offsets from -2 to 2 to make it not perfectly straight
    const getOffset = () => (Math.random() - 0.5) * 6;

    context.moveTo(x + getOffset(), y + getOffset());
    // top
    context.lineTo(x + w + getOffset(), y + getOffset());
    // right
    context.lineTo(x + w + getOffset(), y + h + getOffset());
    // bottom
    context.lineTo(x + getOffset(), y + h + getOffset());
    // left
    context.closePath();
    context.stroke();
}
