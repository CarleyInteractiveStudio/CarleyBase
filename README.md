# Supabase Clone

This project is a self-hosted, open-source alternative to Supabase, built from the ground up to provide a similar set of backend-as-a-service features. It includes a relational database (PostgreSQL), REST and real-time APIs, authentication, file storage (MinIO), and serverless functions.

## 🚀 Features

- **🗄️ PostgreSQL Database**: Full-featured SQL database with schema management.
- **🔐 Authentication**: JWT-based authentication with email/password and Row Level Security (RLS) for data protection.
- **🔁 Real-time API**: WebSocket integration to listen for database changes in real-time.
- **🗂️ File Storage**: S3-compatible object storage using MinIO, with support for pre-signed URLs.
- **⚡ Serverless Functions**: Execute custom TypeScript functions on-demand via an HTTP endpoint.
- **🧑‍💻 Admin Panel**: A Next.js-based web interface for managing projects and files.
- **📚 API Documentation**: Automatically generated OpenAPI (Swagger) documentation.

## 🧱 Tech Stack

- **Backend**: Node.js, Express.js, PostgreSQL, MinIO
- **Frontend (Admin Panel)**: Next.js, React, Tailwind CSS
- **Deployment**: Docker, Docker Compose

## 🛠️ Getting Started

### Prerequisites

- [Docker](https://www.docker.com/get-started) and [Docker Compose](https://docs.docker.com/compose/install/)
- [Node.js](https://nodejs.org/) (v16 or later)
- [npm](https://www.npmjs.com/get-npm)

### Installation & Setup

1.  **Clone the repository:**
    ```bash
    git clone <repository-url>
    cd supabase-clone
    ```

2.  **Install dependencies:**
    This project uses npm workspaces. Install all dependencies from the root directory.
    ```bash
    npm install
    ```

3.  **Start the backend services (PostgreSQL & MinIO):**
    This command will start the required services in the background.
    ```bash
    sudo docker compose up -d
    ```

4.  **Initialize the database:**
    This script creates the necessary tables and enables extensions.
    ```bash
    sudo docker exec -i app-postgres-1 psql -U user -d supabase_clone < init.sql
    ```

5.  **Apply Row Level Security policies:**
    ```bash
    sudo docker exec -i app-postgres-1 psql -U user -d supabase_clone < rls.sql
    ```

### Running the Application

You can run the API server and the admin panel in separate terminals from the root directory.

- **Run the API Server:**
  ```bash
  npm run dev:api
  ```
  The API server will be available at `http://localhost:3000`.

- **Run the Admin Panel:**
  ```bash
  npm run dev:admin
  ```
  The admin panel will be available at `http://localhost:3001` (or the next available port).

## 📖 API Documentation

The API is documented using OpenAPI (Swagger). Once the API server is running, you can access the interactive documentation at:

[http://localhost:3000/api-docs](http://localhost:3000/api-docs)

From there, you can explore all the available endpoints, see their request/response schemas, and even try them out directly from your browser.

## 📁 Project Structure

The project is organized as a monorepo with the following structure:

```
.
├── packages/
│   ├── api-server/       # Express.js backend for API, auth, etc.
│   ├── admin-panel/      # Next.js frontend for administration
│   └── functions-engine/ # Engine for running serverless functions
├── docker-compose.yml    # Defines PostgreSQL and MinIO services
├── init.sql              # Initial database schema
├── rls.sql               # Row Level Security policies
└── package.json          # Root package configuration
```