const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

console.log('Serving from:', PUBLIC_DIR);

// Serve index.html for root
app.get('/', (req, res) => {
  console.log('Root route hit!');
  res.sendFile('index.html', { root: PUBLIC_DIR });
});

// Serve static files
app.use(express.static(PUBLIC_DIR));

// Fallback for SPA
app.get('*', (req, res) => {
  res.sendFile('index.html', { root: PUBLIC_DIR });
});

app.listen(PORT, () => {
  console.log(`Test server running on http://localhost:${PORT}`);
});