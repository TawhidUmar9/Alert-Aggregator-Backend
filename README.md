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

- Node.js 22 or newer
- A Supabase project
- A Google Gemini API key

## Environment Configuration

Create a `.env` file in the root directory and configure the following variables. **Never commit your `.env` file to version control, as it contains sensitive API keys and secrets.**

```
PORT=3000
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_KEY=your_supabase_service_key
GEMINI_API_KEY=your_gemini_api_key
SSH_KEK_BASE64=base64_encoded_32_byte_key
SSH_KEK_KEY_ID=local/v1
```

Passwords are managed by Supabase Auth (`auth.users`), not the `profiles` table.
SSH private keys are never stored in plaintext: each key is encrypted with a
unique DEK, and that DEK is wrapped by `SSH_KEK_BASE64` (local stand-in for
Vault/KMS).

## Setup and Installation

1. Run `db.sql` in the Supabase SQL editor to create the application tables,
   profile synchronization trigger, relationships, indexes, and RLS policies.

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Build for production:
   ```bash
   npm run build
   ```

5. Start the production server:
   ```bash
   npm start
   ```

## Authentication API

All request and response bodies use JSON.

- `POST /api/auth/register` — accepts `email`, `password`, and `full_name`.
- `POST /api/auth/login` — accepts `email` and `password`.
- `POST /api/auth/refresh` — accepts `refresh_token` and rotates the session.
- `POST /api/auth/logout` — requires `Authorization: Bearer <access_token>` and
  revokes the user's sessions.

Registration may return a `null` session when email confirmation is enabled in
Supabase. The user must confirm their email before logging in. Access tokens are
Supabase tokens and should be sent as Bearer tokens to protected API routes.

## Project Structure

- `src/server.ts`: Application entry point and server setup.
- `src/routes/`: Express route handlers (webhook and actions).
- `src/middlewares/`: Custom middlewares for authentication and payload sanitization.
- `src/services/`: External service integrations (Gemini AI, SSH).
- `src/workers/`: Background workers (log processing loop).
- `src/config/`: Client initialization for external dependencies (Supabase).
