import serverlessExpress from '@vendia/serverless-express';
import express from 'express';
import dotenv from 'dotenv';
import audioSuno from './AudioSuno.js';

dotenv.config();

const app = express();
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    status: "running",
    message: "Audio Suno API Server",
    endpoints: {
      POST: "/audio - Run audio suno automation"
    }
  });
});

app.post("/audio", audioSuno);

// Export Lambda handler
export const handler = serverlessExpress({ app });
