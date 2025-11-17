require('dotenv').config();
const express = require('express');
const multer = require('multer');
const ffmpeg = require('fluent-ffmpeg');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);
const PORT = process.env.PORT || 3000;

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB limit
});

// Middleware
app.use(express.static('public'));
app.use(express.json());
app.set('view engine', 'ejs');

// Routes
app.get('/', (req, res) => {
  res.render('index');
});

app.post('/upload', upload.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No video file uploaded' });
  }

  const videoPath = req.file.path;
  const sessionId = Date.now().toString();
  const framesDir = path.join(__dirname, 'frames', sessionId);

  try {
    // Create frames directory
    if (!fs.existsSync(framesDir)) {
      fs.mkdirSync(framesDir, { recursive: true });
    }

    // Extract frames (1 per second)
    await extractFrames(videoPath, framesDir);

    // Extract subtitles if available
    const subtitles = await extractSubtitles(videoPath, framesDir);

    // Get all extracted frames
    const frameFiles = fs.readdirSync(framesDir)
      .filter(file => file.endsWith('.jpg'))
      .sort();

    // Clean up video file
    fs.unlinkSync(videoPath);

    // Return session ID and frame list for user selection
    res.json({
      success: true,
      sessionId: sessionId,
      framesCount: frameFiles.length,
      frames: frameFiles.map((file, index) => ({
        id: index,
        filename: file,
        path: `/frames/${sessionId}/${file}`,
        second: index + 1
      })),
      subtitles: subtitles
    });

  } catch (error) {
    console.error('Error processing video:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/search-captions', (req, res) => {
  const { sessionId, term } = req.query;

  if (!sessionId || !term) {
    return res.status(400).json({ error: 'Session ID and search term are required' });
  }

  const subtitlesPath = path.join(__dirname, 'frames', sessionId, 'subtitles.srt');

  if (!fs.existsSync(subtitlesPath)) {
    return res.json([]); // No subtitles for this session
  }

  try {
    const subtitles = parseSRT(subtitlesPath);
    const searchResults = subtitles.filter(sub => 
      sub.text.toLowerCase().includes(term.toLowerCase())
    );

    res.json(searchResults);
  } catch (error) {
    console.error('Error searching captions:', error);
    res.status(500).json({ error: 'Failed to search captions' });
  }
});

// Serve frame images
app.use('/frames', express.static(path.join(__dirname, 'frames')));

// WebSocket connection for real-time analysis
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('analyze-frames', async (data) => {
    const { sessionId, frameIndices } = data;
    const framesDir = path.join(__dirname, 'frames', sessionId);

    if (!fs.existsSync(framesDir)) {
      socket.emit('error', { message: 'Session not found' });
      return;
    }

    const frameFiles = fs.readdirSync(framesDir)
      .filter(file => file.endsWith('.jpg'))
      .sort();

    console.log(`Starting analysis of ${frameIndices.length} selected frames...`);
    
    for (let i = 0; i < frameIndices.length; i++) {
      const frameIndex = frameIndices[i];
      const frameFile = frameFiles[frameIndex];
      
      if (!frameFile) {
        socket.emit('frame-analyzed', {
          frameIndex: frameIndex,
          error: 'Frame not found'
        });
        continue;
      }

      const framePath = path.join(framesDir, frameFile);
      console.log(`Analyzing frame ${i + 1}/${frameIndices.length}: ${frameFile} (index ${frameIndex})`);
      
      try {
        const analysis = await analyzeFrame(framePath);
        socket.emit('frame-analyzed', {
          frameIndex: frameIndex,
          frame: frameFile,
          analysis: analysis,
          progress: {
            current: i + 1,
            total: frameIndices.length
          }
        });
        console.log(`✓ Frame ${i + 1} analyzed successfully`);
      } catch (error) {
        console.error(`✗ Error analyzing frame ${i + 1}:`, error.message);
        socket.emit('frame-analyzed', {
          frameIndex: frameIndex,
          frame: frameFile,
          error: error.message,
          progress: {
            current: i + 1,
            total: frameIndices.length
          }
        });
      }
    }

    socket.emit('analysis-complete', {
      totalAnalyzed: frameIndices.length
    });
    console.log(`Analysis complete! Processed ${frameIndices.length} frames.`);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Extract subtitles from video
function extractSubtitles(videoPath, outputDir) {
  return new Promise((resolve, reject) => {
    const subtitlePath = path.join(outputDir, 'subtitles.srt');

    ffmpeg(videoPath)
      .outputOptions([
        '-map 0:s:0', // Extract first subtitle stream
        '-f srt'      // Output format
      ])
      .output(subtitlePath)
      .on('end', () => {
        console.log('Subtitle extraction completed');
        // Parse the SRT file
        if (fs.existsSync(subtitlePath)) {
          const subtitles = parseSRT(subtitlePath);
          resolve(subtitles);
        } else {
          resolve([]); // No subtitles found
        }
      })
      .on('error', (err) => {
        console.log('No subtitles found or error extracting:', err.message);
        resolve([]); // Return empty array if no subtitles
      })
      .run();
  });
}

// Parse SRT file into array of subtitle objects
function parseSRT(srtPath) {
  const content = fs.readFileSync(srtPath, 'utf8');
  const lines = content.split('\n');
  const subtitles = [];
  let current = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) continue;

    // Check if line is a number (subtitle index)
    if (/^\d+$/.test(line)) {
      if (current.text) {
        subtitles.push(current);
      }
      current = { index: parseInt(line) };
    }
    // Check if line is timestamp
    else if (line.includes('-->')) {
      const [start, end] = line.split(' --> ');
      current.start = timeToSeconds(start);
      current.end = timeToSeconds(end);
    }
    // Text lines
    else {
      if (!current.text) current.text = '';
      current.text += (current.text ? '\n' : '') + line;
    }
  }

  if (current.text) {
    subtitles.push(current);
  }

  return subtitles;
}

// Convert SRT timestamp to seconds
function timeToSeconds(timeStr) {
  const [time, ms] = timeStr.split(',');
  const [hours, minutes, seconds] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds + (ms ? parseInt(ms) / 1000 : 0);
}

// Extract frames from video (1 per second)
function extractFrames(videoPath, outputDir) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .outputOptions([
        '-vf fps=1', // 1 frame per second
        '-q:v 2'      // Quality setting
      ])
      .output(path.join(outputDir, 'frame-%04d.jpg'))
      .on('end', () => {
        console.log('Frame extraction completed');
        resolve();
      })
      .on('error', (err) => {
        console.error('Error extracting frames:', err);
        reject(err);
      })
      .run();
  });
}

// Analyze frame using Gemini Nano via OpenRouter
async function analyzeFrame(framePath) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY not configured in .env file');
  }

  try {
    // Read image and convert to base64
    const imageBuffer = fs.readFileSync(framePath);
    const base64Image = imageBuffer.toString('base64');

    const response = await axios.post(
      'https://openrouter.ai/api/v1/chat/completions',
      {
        model: process.env.AI_MODEL || 'google/gemini-nano-banana',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Describe what you see in this image in detail.'
              },
              {
                type: 'image_url',
                image_url: {
                  url: `data:image/jpeg;base64,${base64Image}`
                }
              }
            ]
          }
        ]
      },
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'http://localhost:3000',
          'X-Title': 'Video Frame Analyzer'
        },
        timeout: 30000 // 30 second timeout per frame
      }
    );

    return response.data.choices[0].message.content;
  } catch (error) {
    console.error('Error analyzing frame:', error.message);
    if (error.response) {
      console.error('API Response Status:', error.response.status);
      console.error('API Response Data:', JSON.stringify(error.response.data, null, 2));
    }
    return `Error: ${error.response?.data?.error?.message || error.message}`;
  }
}

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('Make sure FFmpeg is installed on your system');
  if (!process.env.OPENROUTER_API_KEY) {
    console.warn('⚠️  WARNING: OPENROUTER_API_KEY not set in .env file');
  }
});
