const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const executeFunction = (tsCode) => {
  return new Promise((resolve, reject) => {
    const tempId = uuidv4();
    const tempDir = path.join(__dirname, '..', 'temp');
    const tempFile = path.join(tempDir, `${tempId}.ts`);

    // Ensure temp directory exists
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    // Write the TypeScript code to a temporary file
    fs.writeFile(tempFile, tsCode, (err) => {
      if (err) {
        return reject({ error: 'Failed to write temporary function file.', details: err });
      }

      // Execute the file using ts-node
      const command = `ts-node ${tempFile}`;
      exec(command, (error, stdout, stderr) => {
        // Clean up the temporary file
        fs.unlink(tempFile, (unlinkErr) => {
          if (unlinkErr) {
            // Log the error but don't fail the whole operation,
            // as the function might have already executed.
            console.error('Failed to clean up temp file:', unlinkErr);
          }
        });

        if (error) {
          return reject({
            error: 'Function execution failed.',
            stdout,
            stderr,
          });
        }

        resolve({ stdout, stderr });
      });
    });
  });
};

module.exports = { executeFunction };