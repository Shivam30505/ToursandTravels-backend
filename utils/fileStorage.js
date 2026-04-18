const fs = require('fs/promises');
const path = require('path');

const IMAGES_DIR = path.join(__dirname, '..', 'images');

function sanitizeFileName(fileName = 'file') {
  return fileName
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'file';
}

async function saveDataUrlFile(file, options = {}) {
  if (!file?.dataUrl) {
    throw new Error(options.requiredMessage || 'File is required');
  }

  const match = file.dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid file format');
  }

  const mimeType = match[1];
  const base64Data = match[2];
  const allowedMimeTypes = options.allowedMimeTypes || {};
  const extension = allowedMimeTypes[mimeType];

  if (!extension) {
    throw new Error(options.invalidTypeMessage || 'Unsupported file type');
  }

  const targetDir = path.join(IMAGES_DIR, options.subdirectory || '');
  await fs.mkdir(targetDir, { recursive: true });

  const safeName = sanitizeFileName(file.name);
  const fileName = `${Date.now()}-${Math.round(Math.random() * 1e6)}-${safeName}.${extension}`;
  const filePath = path.join(targetDir, fileName);

  await fs.writeFile(filePath, Buffer.from(base64Data, 'base64'));

  const normalizedSubdirectory = options.subdirectory ? `/${options.subdirectory}` : '';
  return `/images${normalizedSubdirectory}/${fileName}`;
}

module.exports = {
  IMAGES_DIR,
  saveDataUrlFile,
};
