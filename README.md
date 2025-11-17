# Video Frame Extractor & AI Analyzer

A Node.js application that extracts frames from videos (1 frame per second) and analyzes them using Gemini Nano via OpenRouter API.

## Features

- 📹 Extract frames from MP4 videos (1 frame/second)
- 🤖 AI-powered image analysis using Gemini Nano (via OpenRouter)
- 🎨 Modern UI with EJS templates and Tailwind CSS
- 📊 Process long videos (e.g., 20+ minutes)
- 🔓 No authentication required

## Prerequisites

- Node.js (v14 or higher)
- FFmpeg installed on your system
- OpenRouter API key

### Installing FFmpeg

**Ubuntu/Debian:**
```bash
sudo apt update
sudo apt install ffmpeg
```

**macOS:**
```bash
brew install ffmpeg
```

**Windows:**
Download from [ffmpeg.org](https://ffmpeg.org/download.html)

## Installation

1. Clone or download this repository

2. Install dependencies:
```bash
npm install
```

3. Create a `.env` file from the example:
```bash
cp .env.example .env
```

4. Edit `.env` and add your OpenRouter API key:
```
OPENROUTER_API_KEY=your_actual_api_key_here
```

Get your API key from: https://openrouter.ai/keys

## Usage

1. Start the server:
```bash
npm start
```

2. Open your browser and navigate to:
```
http://localhost:3000
```

3. Upload a video file (.mp4, .avi, .mov, etc.)

4. The application will:
   - Extract frames (1 per second)
   - Send each frame to Gemini Nano for analysis
   - Display results in the browser

## Project Structure

```
my-video-img-extractor/
├── server.js           # Main application server
├── package.json        # Dependencies and scripts
├── .env               # Environment variables (create from .env.example)
├── .env.example       # Environment variables template
├── README.md          # This file
├── views/
│   └── index.ejs      # Main UI template
├── public/            # Static files (CSS, JS)
├── uploads/           # Temporary video uploads
└── frames/            # Extracted video frames
```

## Configuration

Edit `.env` to customize:

- `OPENROUTER_API_KEY`: Your OpenRouter API key (required)
- `PORT`: Server port (default: 3000)
- `AI_MODEL`: AI model to use (default: google/gemini-nano-banana)

## Scripts

- `npm start` - Start the server
- `npm run dev` - Start with nodemon (auto-restart on changes)
- `npm test` - Run tests (to be implemented)

## API Endpoints

- `GET /` - Main application interface
- `POST /upload` - Upload video file
- `POST /analyze` - Analyze uploaded video

## Troubleshooting

**"FFmpeg not found" error:**
- Make sure FFmpeg is installed and available in your system PATH

**"API key not configured" error:**
- Check that `.env` file exists and contains a valid OPENROUTER_API_KEY

**Video upload fails:**
- Check file size limits (default: 100MB)
- Ensure `uploads/` directory has write permissions

## License

ISC

## Contributing

Feel free to submit issues and enhancement requests!
