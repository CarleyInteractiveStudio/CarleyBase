const express = require('express');
const { Pool } = require('pg');
const http = require('http');
const WebSocket = require('ws');
const swaggerJsDoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const app = express();

// --- Security Middleware ---
app.use(cors()); // Enable CORS for all routes
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});
app.use(limiter); // Apply the rate limiter to all requests

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const port = 3000;

app.use(express.json());

// --- Swagger Setup ---
const swaggerOptions = {
  swaggerDefinition: {
    openapi: '3.0.0',
    info: {
      title: 'Supabase Clone API',
      version: '1.0.0',
      description: 'API for a Supabase clone with projects, auth, and storage',
    },
    servers: [
      {
        url: `http://localhost:${port}`,
      },
    ],
  },
  apis: ['./src/index.js'], // Pointing to this file for JSDoc comments
};

const swaggerDocs = swaggerJsDoc(swaggerOptions);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));

// --- Auth Dependencies ---
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

// --- JWT Secret ---
// In a real app, use an environment variable
const JWT_SECRET = 'your-super-secret-key';

// --- MinIO Client Setup ---
const Minio = require('minio');
const multer = require('multer');

const minioClient = new Minio.Client({
  endPoint: 'localhost',
  port: 9000,
  useSSL: false,
  accessKey: 'minioadmin',
  secretKey: 'minioadmin',
});

const bucketName = 'uploads';

// Check if bucket exists, create it if not
minioClient.bucketExists(bucketName, (err, exists) => {
  if (err) {
    return console.log(err);
  }
  if (!exists) {
    minioClient.makeBucket(bucketName, 'us-east-1', (err) => {
      if (err) return console.log('Error creating bucket.', err);
      console.log(`Bucket created successfully: ${bucketName}`);
    });
  }
});

const upload = multer({ storage: multer.memoryStorage() });


// Database connection pool
const pool = new Pool({
  user: 'user',
  host: 'localhost',
  database: 'supabase_clone',
  password: 'password',
  port: 5432,
});

// WebSocket connection handling
wss.on('connection', (ws) => {
  console.log('Client connected');
  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

// Function to broadcast messages to all clients
function broadcast(data) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

// Routes
app.get('/', (req, res) => {
  res.send('Hello from the API server!');
});

// --- Auth Routes ---

/**
 * @swagger
 * /auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       201:
 *         description: User created successfully
 *       400:
 *         description: Invalid input
 */
app.post('/auth/register', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const newUser = await pool.query(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
      [email, password_hash]
    );

    res.status(201).json(newUser.rows[0]);
  } catch (err) {
    if (err.code === '23505') { // Unique violation
      return res.status(400).json({ error: 'User with this email already exists' });
    }
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Log in a user
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Successful login, returns a JWT token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 token:
 *                   type: string
 *       400:
 *         description: Invalid credentials
 */
app.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const userResult = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (userResult.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    const user = userResult.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid credentials' });
    }

    const payload = {
      user: {
        id: user.id,
        email: user.email,
      },
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });

    res.json({ token });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// --- Auth Middleware ---
const authMiddleware = (req, res, next) => {
  const authHeader = req.header('Authorization');
  if (!authHeader) {
    return res.status(401).json({ error: 'No token, authorization denied' });
  }

  const token = authHeader.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ error: 'Token format is invalid' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded.user;
    next();
  } catch (err) {
    res.status(401).json({ error: 'Token is not valid' });
  }
};

// Helper for RLS queries
const queryWithRLS = async (req, sql, params) => {
  const client = await pool.connect();
  try {
    // Set the user_id for the current transaction for RLS
    await client.query(`SET LOCAL request.user_id = '${req.user.id}'`);
    const result = await client.query(sql, params);
    return result;
  } finally {
    client.release();
  }
};

/**
 * @swagger
 * /projects/{projectId}/files:
 *   get:
 *     summary: Get all files for a specific project
 *     tags: [Storage]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the project
 *     responses:
 *       200:
 *         description: A list of files for the project
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/File'
 *       403:
 *         description: Access denied
 *     security:
 *       - bearerAuth: []
 */
app.get('/projects/:projectId/files', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;

    // First, verify the user has access to the project using RLS.
    const projectResult = await queryWithRLS(req, 'SELECT id FROM projects WHERE id = $1', [projectId]);
    if (projectResult.rows.length === 0) {
      return res.status(403).json({ error: 'Access denied: project not found or user does not have permission.' });
    }

    // If access is confirmed, fetch the files for that project.
    const filesResult = await pool.query('SELECT * FROM files WHERE project_id = $1', [projectId]);

    res.json(filesResult.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

// --- Serverless Functions Route ---
const { executeFunction } = require('functions-engine');

/**
 * @swagger
 * /functions/execute:
 *   post:
 *     summary: Execute a serverless TypeScript function
 *     tags: [Functions]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code:
 *                 type: string
 *                 description: The TypeScript code to execute.
 *     responses:
 *       200:
 *         description: Function executed successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 stdout:
 *                   type: string
 *                 stderr:
 *                   type: string
 *       400:
 *         description: No code provided.
 *       500:
 *         description: Function execution failed.
 *     security:
 *       - bearerAuth: []
 */
app.post('/functions/execute', authMiddleware, async (req, res) => {
  const { code } = req.body;

  if (!code) {
    return res.status(400).json({ error: 'No code provided to execute.' });
  }

  try {
    const result = await executeFunction(code);
    res.json(result);
  } catch (executionError) {
    res.status(500).json(executionError);
  }
});


// --- Storage Routes ---

/**
 * @swagger
 * /files/upload/{projectId}:
 *   post:
 *     summary: Upload a file to a project
 *     tags: [Storage]
 *     parameters:
 *       - in: path
 *         name: projectId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the project to upload the file to
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: File uploaded successfully
 *       403:
 *         description: User does not have access to this project
 *     security:
 *       - bearerAuth: []
 */
app.post('/files/upload/:projectId', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    const { projectId } = req.params;
    const { file } = req;

    if (!file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Verify user has access to the project
    const projectResult = await queryWithRLS(req, 'SELECT id FROM projects WHERE id = $1', [projectId]);
    if (projectResult.rows.length === 0) {
      return res.status(403).json({ error: 'Access denied: project not found or user does not have permission.' });
    }

    const objectName = `${projectId}/${Date.now()}_${file.originalname}`;

    await minioClient.putObject(bucketName, objectName, file.buffer, file.size);

    const newFile = await pool.query(
      'INSERT INTO files (project_id, name, path, size, mime_type) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [projectId, file.originalname, objectName, file.size, file.mimetype]
    );

    res.status(201).json(newFile.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /files/download/{fileId}:
 *   get:
 *     summary: Get a pre-signed URL to download a file
 *     tags: [Storage]
 *     parameters:
 *       - in: path
 *         name: fileId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the file to download
 *     responses:
 *       200:
 *         description: A pre-signed URL for the file
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 url:
 *                   type: string
 *       404:
 *         description: File not found
 *       403:
 *         description: Access denied
 *     security:
 *       - bearerAuth: []
 */
app.get('/files/download/:fileId', authMiddleware, async (req, res) => {
  try {
    const { fileId } = req.params;

    // Verify user has access to the file via project ownership
    const fileResult = await queryWithRLS(
      req,
      `SELECT f.path
       FROM files f
       JOIN projects p ON f.project_id = p.id
       WHERE f.id = $1`,
      [fileId]
    );

    if (fileResult.rows.length === 0) {
      return res.status(404).json({ error: 'File not found or access denied.' });
    }

    const objectName = fileResult.rows[0].path;

    const presignedUrl = await minioClient.presignedGetObject(bucketName, objectName, 60 * 5); // 5-minute expiry

    res.json({ url: presignedUrl });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});


// --- Projects CRUD ---

/**
 * @swagger
 * tags:
 *   name: Projects
 *   description: API for managing projects
 */

/**
 * @swagger
 * /projects:
 *   get:
 *     summary: Retrieve a list of projects
 *     tags: [Projects]
 *     responses:
 *       200:
 *         description: A list of projects.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Project'
 *     security:
 *       - bearerAuth: []
 */
app.get('/projects', authMiddleware, async (req, res) => {
  try {
    // RLS automatically filters by user_id
    const allProjects = await queryWithRLS(req, 'SELECT * FROM projects');
    res.json(allProjects.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /projects/{id}:
 *   get:
 *     summary: Retrieve a single project by ID
 *     tags: [Projects]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The project ID
 *     responses:
 *       200:
 *         description: A single project.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Project'
 *       404:
 *         description: Project not found
 */
app.get('/projects/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    // RLS handles the user_id check
    const project = await queryWithRLS(req, 'SELECT * FROM projects WHERE id = $1', [id]);

    if (project.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    res.json(project.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /projects:
 *   post:
 *     summary: Create a new project
 *     tags: [Projects]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *     responses:
 *       201:
 *         description: The created project.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Project'
 *     security:
 *       - bearerAuth: []
 */
app.post('/projects', authMiddleware, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Project name is required' });
    }
    // RLS 'WITH CHECK' policy will enforce that the user_id matches the one set in the transaction
    const newProject = await queryWithRLS(
      req,
      'INSERT INTO projects (name, user_id) VALUES ($1, $2) RETURNING *',
      [name, req.user.id]
    );
    const project = newProject.rows[0];
    broadcast({ event: 'project_created', payload: project });
    res.status(201).json(project);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /projects/{id}:
 *   put:
 *     summary: Update a project by ID
 *     tags: [Projects]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The project ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *     responses:
 *       200:
 *         description: The updated project.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Project'
 *       404:
 *         description: Project not found
 *     security:
 *       - bearerAuth: []
 */
app.put('/projects/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Project name is required' });
    }
    // RLS policy ensures user can only update their own project
    const updateProject = await queryWithRLS(
      req,
      'UPDATE projects SET name = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [name, id]
    );

    if (updateProject.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    const project = updateProject.rows[0];
    broadcast({ event: 'project_updated', payload: project });
    res.json(project);
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * /projects/{id}:
 *   delete:
 *     summary: Delete a project by ID
 *     tags: [Projects]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The project ID
 *     responses:
 *       200:
 *         description: Project deleted successfully
 *       404:
 *         description: Project not found
 *     security:
 *       - bearerAuth: []
 */
app.delete('/projects/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    // RLS policy ensures user can only delete their own project
    const deleteProject = await queryWithRLS(req, 'DELETE FROM projects WHERE id = $1 RETURNING *', [
      id,
    ]);

    if (deleteProject.rows.length === 0) {
      return res.status(404).json({ error: 'Project not found' });
    }
    broadcast({ event: 'project_deleted', payload: { id } });
    res.json({ message: 'Project deleted successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
});

/**
 * @swagger
 * components:
 *   securitySchemes:
 *     bearerAuth:
 *       type: http
 *       scheme: bearer
 *       bearerFormat: JWT
 *   schemas:
 *     Project:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *         user_id:
 *           type: string
 *           format: uuid
 *         name:
 *           type: string
 *         created_at:
 *           type: string
 *           format: date-time
 *         updated_at:
 *           type: string
 *           format: date-time
 */

server.listen(port, () => {
  console.log(`API server with WebSocket listening at http://localhost:${port}`);
});