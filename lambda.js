import serverlessExpress from '@vendia/serverless-express';
import express from 'express';
import dotenv from 'dotenv';
import audioSuno from './AudioSuno.js';

dotenv.config();

const app = express();

// Increase JSON payload limit for large requests
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get("/", (req, res) => {
    res.json({
        status: "running",
        message: "Audio Suno API Server on AWS Lambda",
        environment: process.env.AWS_EXECUTION_ENV || "local",
        endpoints: {
            "POST /audio": "Run audio suno automation",
            "GET /health": "Health check"
        }
    });
});

// Health check
app.get("/health", (req, res) => {
    res.json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        chrome: process.env.CHROME_PATH || "/usr/bin/google-chrome"
    });
});

// Main automation endpoint
app.post("/audio", audioSuno);

// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Express error:', err);
    res.status(500).json({
        success: false,
        error: err.message,
        stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
});

// Export Lambda handler with configuration
export const handler = serverlessExpress({
    app,
    binarySettings: {
        contentTypes: ['image/*', 'audio/*', 'video/*']
    }
});
