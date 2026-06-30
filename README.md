# Alert Aggregator Backend

This is the backend service for the Alert Aggregator application. It acts as an ingestion pipeline and processing engine for infrastructure logs and alerts.

## Overview

The system receives raw infrastructure logs via a high-speed webhook, securely queues them in a database, and processes them asynchronously using Google Gemini AI. The AI extracts structured, actionable data (such as titles, severities, and suggested remediations). Once processed, these structured logs are made available to a mobile application. Authorized mobile users can then trigger remote execution via SSH to automatically resolve the identified issues.

## Features

- High-speed log ingestion webhook.
- Payload sanitization to strip PII and sensitive credentials from incoming logs before they are stored.
- Background worker for asynchronous log processing.
- Structured AI analysis utilizing Google Gemini 2.5 Flash to convert raw, unstructured logs into strict JSON schemas.
- Remote command execution via SSH for automated infrastructure remediations.
- Dual authentication methods (Project Tokens for servers, JWT for mobile clients).

## Prerequisites

- Node.js
- A Supabase project
- A Google Gemini API key

## Environment Configuration

Create a `.env` file in the root directory and configure the following variables. **Never commit your `.env` file to version control, as it contains sensitive API keys and secrets.**

```
PORT=3000
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_supabase_service_key
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_jwt_secret
```

## Setup and Installation

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   ```

4. Start the production server:
   ```bash
   npm start
   ```

## Project Structure

- `src/server.ts`: Application entry point and server setup.
- `src/routes/`: Express route handlers (webhook and actions).
- `src/middlewares/`: Custom middlewares for authentication and payload sanitization.
- `src/services/`: External service integrations (Gemini AI, SSH).
- `src/workers/`: Background workers (log processing loop).
- `src/config/`: Client initialization for external dependencies (Supabase).
